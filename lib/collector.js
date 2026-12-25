/**
 * Zero-dependency unified token usage collector for DSH native sessions and
 * external ACP/CLI harnesses (Antigravity/agy, Claude Code, Codex, Pi, OpenCode,
 * WorkBuddy, Devin, and custom harnesses).
 */

import { execFile } from 'node:child_process';
import { readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import * as zlib from 'node:zlib';

const execFileAsync = promisify(execFile);
const zstdDecompressAsync = typeof zlib.zstdDecompress === 'function' ? promisify(zlib.zstdDecompress) : null;

const HEX_BINDING_RE = /^[a-f0-9]{64}\.json$/;
const HEX_REPORT_RE = /^[a-f0-9]{64}\.json\.reports$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export const BUILTIN_EXTERNAL_HARNESSES = new Set([
  'antigravity',
  'claude-code',
  'codex',
  'pi',
  'opencode',
  'workbuddy',
  'devin',
]);

export const DEFAULT_SOURCE_LABELS = {
  'dsh-native': 'DSH 原生',
  antigravity: 'Antigravity (agy)',
  'claude-code': 'Claude Code',
  codex: 'Codex',
  pi: 'Pi',
  opencode: 'OpenCode',
  workbuddy: 'WorkBuddy',
  devin: 'Devin',
};

function nonNeg(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
}

function cleanModel(value) {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed === '—' || trimmed === 'unreported' || trimmed === '<synthetic>') return undefined;
  return trimmed;
}

function parseTimestamp(value, fallbackMs) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return fallbackMs;
}

function expandHome(rawPath, home) {
  if (!rawPath) return '';
  const trimmed = rawPath.trim();
  if (trimmed === '~') return home;
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) return join(home, trimmed.slice(2));
  return trimmed;
}

function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
}

/** Formats a UTC timestamp into `YYYY-MM-DD` in the target timezone offset (or host local timezone). */
export function formatDateKey(timestampMs, tzOffsetMinutes) {
  const hostOffset = new Date(timestampMs).getTimezoneOffset();
  if (tzOffsetMinutes === undefined || tzOffsetMinutes === hostOffset) {
    const d = new Date(timestampMs);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }
  const shifted = new Date(timestampMs - tzOffsetMinutes * 60_000);
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
}

export function formatMonthKey(timestampMs, tzOffsetMinutes) {
  return formatDateKey(timestampMs, tzOffsetMinutes).slice(0, 7);
}

function addDaysToDateKey(dateKey, days) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function daysInMonth(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function enumerateDateKeys(startKey, endKey) {
  const keys = [];
  let cursor = startKey;
  let guard = 0;
  while (cursor <= endKey && guard < 400) {
    keys.push(cursor);
    cursor = addDaysToDateKey(cursor, 1);
    guard++;
  }
  return keys;
}

function hitRate(inputTokens, cacheReadTokens, cacheWriteTokens) {
  const totalInput = inputTokens + cacheReadTokens + cacheWriteTokens;
  return totalInput > 0 ? cacheReadTokens / totalInput : 0;
}

async function listFiles(dir, predicate, maxDepth = 6) {
  const out = [];
  const walk = async (current, depth) => {
    if (depth > maxDepth) return;
    let entries;
    try { entries = await readdir(current, { withFileTypes: true }); }
    catch { return; }
    for (const entry of entries) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) await walk(full, depth + 1);
      else if (entry.isFile() && predicate(entry.name, full)) out.push(full);
    }
  };
  await walk(dir, 0);
  return out;
}

async function readTextMaybeZstd(filePath) {
  if (!filePath.endsWith('.zstd')) return readFile(filePath, 'utf8');
  if (zstdDecompressAsync) {
    const buf = await readFile(filePath);
    const out = await zstdDecompressAsync(buf);
    return out.toString('utf8');
  }
  const { stdout } = await execFileAsync('zstd', ['-dc', filePath], { maxBuffer: 64 * 1024 * 1024 });
  return stdout;
}

/**
 * Parses a DSH session JSONL text (from `session.v4.jsonl.zstd` or plain `.jsonl`).
 * Separates native DSH model events from external Harness events written by dsh-harness-provider.
 */
export function parseDshSessionJsonl(content, fallbackSessionId, fallbackMs, externalHarnessIds = BUILTIN_EXTERNAL_HARNESSES, boundHarness) {
  const nativeSamples = [];
  const externalSamples = [];
  let sessionId = fallbackSessionId;
  let lastProvider = boundHarness || 'dsh';
  let lastModel = 'unknown';

  for (const line of content.split(/\r?\n/)) {
    if (!line) continue;
    let ev;
    try { ev = JSON.parse(line); } catch { continue; }
    if (!ev || typeof ev !== 'object') continue;
    if (ev.type === 'session' && typeof ev.id === 'string' && ev.id.trim()) {
      sessionId = ev.id.trim();
      continue;
    }
    if (ev.type === 'request/header') {
      const cfg = ev.data?.header?.config;
      if (cfg && typeof cfg === 'object') {
        if (typeof cfg.provider === 'string' && cfg.provider.trim()) lastProvider = cfg.provider.trim();
        if (typeof cfg.model === 'string' && cfg.model.trim()) lastModel = cfg.model.trim();
      }
      continue;
    }

    let usage = null;
    let provider = lastProvider;
    let model = lastModel;

    if (ev.type === 'assistant/message') {
      usage = ev.data?.usage;
      const src = ev.data?.message?.source;
      if (src && typeof src === 'object') {
        if (typeof src.provider === 'string' && src.provider.trim()) {
          provider = src.provider.trim();
          lastProvider = provider;
        }
        if (typeof src.model === 'string' && src.model.trim()) {
          model = src.model.trim();
          lastModel = model;
        }
      }
    } else if (ev.type === 'assistant/attempt' && Array.isArray(ev.data?.stream)) {
      for (const frame of ev.data.stream) {
        if (frame?.chunk?.type === 'usage' && frame.chunk.usage) {
          usage = frame.chunk.usage;
        }
      }
    } else {
      continue;
    }

    if (!usage || typeof usage !== 'object') continue;
    const inputTokens = nonNeg(usage.inputTokens);
    const cacheReadTokens = nonNeg(usage.cacheReadTokens);
    const cacheWriteTokens = nonNeg(usage.cacheWriteTokens);
    const outputTokens = nonNeg(usage.outputTokens);
    const totalTokens = inputTokens + cacheReadTokens + cacheWriteTokens + outputTokens;
    if (totalTokens <= 0) continue;

    const timestampMs = parseTimestamp(ev.time ?? ev.timestamp, fallbackMs);
    const cleanM = cleanModel(model) ?? provider;
    const isExternal = externalHarnessIds.has(provider);

    if (isExternal) {
      externalSamples.push({
        source: provider,
        category: 'acp',
        provider,
        model: cleanM,
        sessionId,
        dshSessionId: sessionId,
        fromDsh: true,
        timestampMs,
        inputTokens,
        cacheReadTokens,
        cacheWriteTokens,
        outputTokens,
        totalTokens,
        requests: 1,
      });
    } else {
      nativeSamples.push({
        source: 'dsh-native',
        category: 'native',
        provider: provider || 'dsh',
        model: cleanM,
        sessionId,
        dshSessionId: sessionId,
        fromDsh: true,
        timestampMs,
        inputTokens,
        cacheReadTokens,
        cacheWriteTokens,
        outputTokens,
        totalTokens,
        requests: 1,
      });
    }
  }
  return { sessionId, nativeSamples, externalSamples };
}

/** Parses one Antigravity `transcript.jsonl` into per-response token samples. */
export function parseAntigravityTranscript(content, conversationId, fallbackMs) {
  const samples = [];
  let lastModel;
  for (const line of content.split(/\r?\n/)) {
    if (!line || !line.includes('tokens')) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    if (!row || typeof row !== 'object') continue;
    const model = cleanModel(row.model);
    if (model) lastModel = model;
    const inputTokens = nonNeg(row.input_tokens);
    const cacheReadTokens = nonNeg(row.cache_read_tokens);
    const cacheWriteTokens = nonNeg(row.cache_write_tokens);
    const outputTokens = nonNeg(row.output_tokens);
    const totalTokens = inputTokens + cacheReadTokens + cacheWriteTokens + outputTokens;
    if (totalTokens <= 0) continue;
    samples.push({
      source: 'antigravity',
      category: 'acp',
      provider: 'antigravity',
      model: model ?? lastModel ?? 'antigravity',
      sessionId: conversationId,
      timestampMs: parseTimestamp(row.created_at, fallbackMs),
      inputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      outputTokens,
      totalTokens,
      requests: 1,
    });
  }
  return samples;
}

/** Parses one Claude Code project JSONL file, deduplicating streamed snapshots by message.id / requestId. */
export function parseClaudeSessionJsonl(content, harnessId, fallbackSessionId, fallbackMs) {
  const dedup = new Map();
  let lineIndex = 0;
  for (const line of content.split(/\r?\n/)) {
    lineIndex++;
    if (!line || !line.includes('"usage"')) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    if (!row || row.type !== 'assistant') continue;
    const message = row.message;
    if (!message || typeof message !== 'object') continue;
    const usage = message.usage;
    if (!usage || typeof usage !== 'object') continue;
    const rawModel = typeof message.model === 'string' ? message.model.trim() : '';
    if (rawModel === '<synthetic>') continue;
    const model = cleanModel(rawModel) ?? 'claude';
    const inputTokens = nonNeg(usage.input_tokens);
    const cacheReadTokens = nonNeg(usage.cache_read_input_tokens);
    const cacheWriteTokens = nonNeg(usage.cache_creation_input_tokens);
    const outputTokens = nonNeg(usage.output_tokens);
    const totalTokens = inputTokens + cacheReadTokens + cacheWriteTokens + outputTokens;
    if (totalTokens <= 0) continue;
    const sessionId = typeof row.sessionId === 'string' && row.sessionId.trim() ? row.sessionId.trim() : fallbackSessionId;
    const msgId = typeof message.id === 'string' && message.id.trim() ? message.id.trim() : undefined;
    const reqId = typeof row.requestId === 'string' && row.requestId.trim() ? row.requestId.trim() : undefined;
    const key = msgId ?? reqId ?? `line:${lineIndex}`;
    const sample = {
      source: harnessId,
      category: 'acp',
      provider: harnessId,
      model,
      sessionId,
      timestampMs: parseTimestamp(row.timestamp, fallbackMs),
      inputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      outputTokens,
      totalTokens,
      requests: 1,
    };
    const prev = dedup.get(key);
    if (!prev || sample.totalTokens >= prev.totalTokens) dedup.set(key, sample);
  }
  return [...dedup.values()];
}

function readCodexBucket(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const input = nonNeg(raw.input_tokens);
  const cached = nonNeg(raw.cached_input_tokens);
  const cacheWrite = nonNeg(raw.cache_write_input_tokens);
  const output = nonNeg(raw.output_tokens);
  const total = nonNeg(raw.total_tokens) || (input + output);
  return { input, cached, cacheWrite, output, total };
}

/** Parses one Codex session JSONL file using monotonic deltas on `total_token_usage`. */
export function parseCodexSessionJsonl(content, harnessId, fallbackSessionId, fallbackMs) {
  const samples = [];
  let sessionId = fallbackSessionId;
  let currentModel = 'codex';
  let prevTotal = null;
  for (const line of content.split(/\r?\n/)) {
    if (!line) continue;
    if (!line.includes('session_meta') && !line.includes('turn_context') && !line.includes('token_count')) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    const payload = row?.payload;
    if (!payload || typeof payload !== 'object') continue;
    if (row.type === 'session_meta') {
      if (typeof payload.id === 'string' && payload.id.trim()) sessionId = payload.id.trim();
      continue;
    }
    if (row.type === 'turn_context') {
      const m = cleanModel(payload.model);
      if (m) currentModel = m;
      continue;
    }
    if (row.type !== 'event_msg' || payload.type !== 'token_count') continue;
    const info = payload.info;
    if (!info || typeof info !== 'object') continue;
    const currTotal = readCodexBucket(info.total_token_usage);
    const lastUsage = readCodexBucket(info.last_token_usage);
    let rawInput = 0, cacheRead = 0, cacheWrite = 0, output = 0;
    if (currTotal) {
      if (prevTotal && currTotal.total >= prevTotal.total && currTotal.input >= prevTotal.input && currTotal.output >= prevTotal.output) {
        rawInput = currTotal.input - prevTotal.input;
        cacheRead = Math.max(0, currTotal.cached - prevTotal.cached);
        cacheWrite = Math.max(0, currTotal.cacheWrite - prevTotal.cacheWrite);
        output = currTotal.output - prevTotal.output;
      } else if (lastUsage && prevTotal) {
        rawInput = lastUsage.input;
        cacheRead = lastUsage.cached;
        cacheWrite = lastUsage.cacheWrite;
        output = lastUsage.output;
      } else {
        rawInput = currTotal.input;
        cacheRead = currTotal.cached;
        cacheWrite = currTotal.cacheWrite;
        output = currTotal.output;
      }
      prevTotal = currTotal;
    } else if (lastUsage) {
      rawInput = lastUsage.input;
      cacheRead = lastUsage.cached;
      cacheWrite = lastUsage.cacheWrite;
      output = lastUsage.output;
    } else {
      continue;
    }
    const inputTokens = Math.max(0, rawInput - cacheRead - cacheWrite);
    const totalTokens = inputTokens + cacheRead + cacheWrite + output;
    if (totalTokens <= 0) continue;
    samples.push({
      source: harnessId,
      category: 'acp',
      provider: harnessId,
      model: currentModel,
      sessionId,
      timestampMs: parseTimestamp(row.timestamp, fallbackMs),
      inputTokens,
      cacheReadTokens: cacheRead,
      cacheWriteTokens: cacheWrite,
      outputTokens: output,
      totalTokens,
      requests: 1,
    });
  }
  return samples;
}

/** Resolves default data directories for DSH native sessions, harness bindings, and local ACP/CLI tools. */
export function resolveDefaultSources(env = process.env) {
  const home = env.HOME || homedir();
  const dshRoot = env.DSH_DATA_DIR?.trim() ? resolve(expandHome(env.DSH_DATA_DIR, home)) : join(home, '.dsh');
  const agyBase = env.AGY_APP_DATA_DIR?.trim() ? resolve(expandHome(env.AGY_APP_DATA_DIR, home)) : join(home, '.gemini', 'antigravity-cli');
  const claudeDir = env.CLAUDE_CONFIG_DIR?.trim() ? resolve(expandHome(env.CLAUDE_CONFIG_DIR, home)) : join(home, '.claude');
  const codexDir = env.CODEX_HOME?.trim() ? resolve(expandHome(env.CODEX_HOME, home)) : join(home, '.codex');
  return {
    dshSessionsDir: join(dshRoot, 'sessions'),
    bindingsRoot: join(dshRoot, 'harness-plugin'),
    antigravityBrainDirs: [join(agyBase, 'brain')],
    claudeDirs: [{ harnessId: 'claude-code', dir: claudeDir }],
    codexDirs: [{ harnessId: 'codex', dir: codexDir }],
  };
}

export class TokenUsageCollector {
  constructor() {
    this.fileCache = new Map();
    this.dshSessionCache = new Map();
    this.bindingCache = new Map();
    this.reportCache = new Map();
  }

  async cachedRead(cache, filePath, reader, parse) {
    let info;
    try { info = await stat(filePath); } catch { cache.delete(filePath); return null; }
    const hit = cache.get(filePath);
    if (hit && hit.mtimeMs === info.mtimeMs && hit.size === info.size) return hit.value;
    let text;
    try { text = await reader(filePath); } catch { cache.delete(filePath); return null; }
    const value = parse(text, info.mtimeMs);
    cache.set(filePath, { mtimeMs: info.mtimeMs, size: info.size, value });
    return value;
  }

  pruneCache(cache, activePaths) {
    for (const key of cache.keys()) {
      if (!activePaths.has(key)) cache.delete(key);
    }
  }

  async scanBindings(bindingsRoot) {
    const byNative = new Map();
    const byDshSession = new Map();
    const byHash = new Map();
    const externalIds = new Set(BUILTIN_EXTERNAL_HARNESSES);
    const activeBindings = new Set();
    const activeReports = new Set();
    let entries;
    try { entries = await readdir(bindingsRoot, { withFileTypes: true }); }
    catch { return { byNative, byDshSession, externalIds, reports: [] }; }

    for (const entry of entries) {
      if (!entry.isFile() || !HEX_BINDING_RE.test(entry.name)) continue;
      const full = join(bindingsRoot, entry.name);
      activeBindings.add(full);
      const parsed = await this.cachedRead(this.bindingCache, full, p => readFile(p, 'utf8'), text => {
        try {
          const obj = JSON.parse(text);
          if (!obj || typeof obj.sessionId !== 'string' || typeof obj.harness !== 'string' || obj.harness === 'dsh') return null;
          const nativeSessionId = typeof obj.nativeRef?.nativeSessionId === 'string' && obj.nativeRef.nativeSessionId.trim()
            ? obj.nativeRef.nativeSessionId.trim() : undefined;
          return { dshSessionId: obj.sessionId, harness: obj.harness, ...(nativeSessionId ? { nativeSessionId } : {}) };
        } catch { return null; }
      });
      if (!parsed) continue;
      externalIds.add(parsed.harness);
      byDshSession.set(parsed.dshSessionId, parsed);
      const hash = entry.name.slice(0, 64);
      byHash.set(hash, parsed);
      if (parsed.nativeSessionId) {
        byNative.set(`${parsed.harness}:${parsed.nativeSessionId}`, parsed);
        byNative.set(`*:${parsed.nativeSessionId}`, parsed);
      }
    }
    this.pruneCache(this.bindingCache, activeBindings);

    const reports = [];
    for (const entry of entries) {
      if (!entry.isFile() || !HEX_REPORT_RE.test(entry.name)) continue;
      const full = join(bindingsRoot, entry.name);
      activeReports.add(full);
      const rows = await this.cachedRead(this.reportCache, full, p => readFile(p, 'utf8'), text => {
        try {
          const arr = JSON.parse(text);
          return Array.isArray(arr) ? arr.filter(r => r && typeof r === 'object') : [];
        } catch { return []; }
      });
      if (!rows?.length) continue;
      const hash = entry.name.slice(0, 64);
      const binding = byHash.get(hash);
      for (const r of rows) if (typeof r.harness === 'string' && r.harness && r.harness !== 'dsh') externalIds.add(r.harness);
      reports.push({
        dshSessionId: binding?.dshSessionId ?? `dsh:${hash}`,
        rows,
      });
    }
    this.pruneCache(this.reportCache, activeReports);
    return { byNative, byDshSession, externalIds, reports };
  }

  async collectAllSamples(sources) {
    const { byNative, byDshSession, externalIds, reports } = sources.bindingsRoot
      ? await this.scanBindings(sources.bindingsRoot)
      : { byNative: new Map(), byDshSession: new Map(), externalIds: new Set(BUILTIN_EXTERNAL_HARNESSES), reports: [] };

    const activeFiles = new Set();
    const activeDshFiles = new Set();
    const nativeCoveredDshSessions = new Set();
    const allSamples = [];

    const matchBinding = (harness, nativeSessionId) => {
      return byNative.get(`${harness}:${nativeSessionId}`) ?? byNative.get(`*:${nativeSessionId}`);
    };

    // 1. Antigravity (agy) native transcripts
    for (const brainDir of sources.antigravityBrainDirs ?? []) {
      let convDirs;
      try { convDirs = await readdir(brainDir, { withFileTypes: true }); }
      catch { continue; }
      for (const dir of convDirs) {
        if (!dir.isDirectory()) continue;
        const transcriptPath = join(brainDir, dir.name, '.system_generated', 'logs', 'transcript.jsonl');
        const samples = await this.cachedRead(this.fileCache, transcriptPath, p => readFile(p, 'utf8'), (text, mtimeMs) =>
          parseAntigravityTranscript(text, dir.name, mtimeMs));
        if (!samples) continue;
        activeFiles.add(transcriptPath);
        if (!samples.length) continue;
        const binding = matchBinding('antigravity', dir.name);
        if (binding) nativeCoveredDshSessions.add(binding.dshSessionId);
        for (const s of samples) {
          allSamples.push({
            ...s,
            source: binding?.harness ?? s.source,
            provider: binding?.harness ?? s.provider,
            fromDsh: Boolean(binding),
            ...(binding ? { dshSessionId: binding.dshSessionId } : {}),
          });
        }
      }
    }

    // 2. Claude Code native JSONLs
    for (const { harnessId, dir } of sources.claudeDirs ?? []) {
      const files = await listFiles(join(dir, 'projects'), name => name.endsWith('.jsonl'), 6);
      for (const file of files) {
        activeFiles.add(file);
        const base = basename(file, '.jsonl');
        const parent = basename(dirname(file));
        const fallbackSessionId = parent === 'subagents' ? basename(dirname(dirname(file))) : base;
        const samples = await this.cachedRead(this.fileCache, file, p => readFile(p, 'utf8'), (text, mtimeMs) =>
          parseClaudeSessionJsonl(text, harnessId, fallbackSessionId, mtimeMs));
        if (!samples?.length) continue;
        for (const s of samples) {
          const binding = matchBinding(harnessId, s.sessionId);
          if (binding) nativeCoveredDshSessions.add(binding.dshSessionId);
          allSamples.push({
            ...s,
            source: binding?.harness ?? s.source,
            provider: binding?.harness ?? s.provider,
            fromDsh: Boolean(binding),
            ...(binding ? { dshSessionId: binding.dshSessionId } : {}),
          });
        }
      }
    }

    // 3. Codex native session JSONLs
    for (const { harnessId, dir } of sources.codexDirs ?? []) {
      const files = [
        ...(await listFiles(join(dir, 'sessions'), name => name.endsWith('.jsonl'), 6)),
        ...(await listFiles(join(dir, 'archived_sessions'), name => name.endsWith('.jsonl'), 6)),
      ];
      for (const file of files) {
        activeFiles.add(file);
        const fallbackSessionId = basename(file, '.jsonl');
        const samples = await this.cachedRead(this.fileCache, file, p => readFile(p, 'utf8'), (text, mtimeMs) =>
          parseCodexSessionJsonl(text, harnessId, fallbackSessionId, mtimeMs));
        if (!samples?.length) continue;
        for (const s of samples) {
          const binding = matchBinding(harnessId, s.sessionId);
          if (binding) nativeCoveredDshSessions.add(binding.dshSessionId);
          allSamples.push({
            ...s,
            source: binding?.harness ?? s.source,
            provider: binding?.harness ?? s.provider,
            fromDsh: Boolean(binding),
            ...(binding ? { dshSessionId: binding.dshSessionId } : {}),
          });
        }
      }
    }
    this.pruneCache(this.fileCache, activeFiles);

    // 4. DSH sessions (~/.dsh/sessions/**/session*.jsonl(.zstd)):
    //    - All native model events go to `dsh-native`
    //    - External Harness events not covered by native CLI logs (e.g. Pi, OpenCode, WorkBuddy, Devin) are captured with full 4-bucket breakdown
    const dshSessionCoveredExternal = new Set();
    if (sources.dshSessionsDir) {
      const sessionFiles = await listFiles(
        sources.dshSessionsDir,
        name => (name.endsWith('.jsonl.zstd') || name.endsWith('.jsonl')) && name.startsWith('session'),
        5,
      );
      for (const file of sessionFiles) {
        activeDshFiles.add(file);
        const fallbackId = basename(dirname(file));
        const boundHarness = byDshSession.get(fallbackId)?.harness;
        const parsed = await this.cachedRead(this.dshSessionCache, file, readTextMaybeZstd, (text, mtimeMs) =>
          parseDshSessionJsonl(text, fallbackId, mtimeMs, externalIds, boundHarness));
        if (!parsed) continue;
        for (const s of parsed.nativeSamples) allSamples.push(s);
        if (!nativeCoveredDshSessions.has(parsed.sessionId) && parsed.externalSamples.length) {
          dshSessionCoveredExternal.add(parsed.sessionId);
          for (const s of parsed.externalSamples) allSamples.push(s);
        }
      }
    }
    this.pruneCache(this.dshSessionCache, activeDshFiles);

    // 5. DSH .reports final fallback (only when neither native logs nor DSH session files covered that external session)
    for (const report of reports) {
      if (nativeCoveredDshSessions.has(report.dshSessionId) || dshSessionCoveredExternal.has(report.dshSessionId)) continue;
      for (const row of report.rows) {
        const hasBreakdown = typeof row.inputTokens === 'number' || typeof row.outputTokens === 'number' || typeof row.cacheWriteTokens === 'number';
        const cacheReadTokens = nonNeg(row.cached);
        const cacheWriteTokens = nonNeg(row.cacheWriteTokens);
        const outputTokens = nonNeg(row.outputTokens);
        const rawTotal = nonNeg(row.tokens);
        const inputTokens = hasBreakdown
          ? nonNeg(row.inputTokens)
          : Math.max(0, rawTotal - cacheReadTokens - cacheWriteTokens - outputTokens);
        const totalTokens = hasBreakdown
          ? (inputTokens + cacheReadTokens + cacheWriteTokens + outputTokens) || rawTotal
          : rawTotal;
        if (totalTokens <= 0) continue;
        const harness = row.harness || 'unknown';
        allSamples.push({
          source: harness,
          category: 'acp',
          provider: harness,
          model: cleanModel(row.model) ?? harness,
          sessionId: report.dshSessionId,
          dshSessionId: report.dshSessionId,
          fromDsh: true,
          timestampMs: parseTimestamp(row.ended || row.started, Date.now()),
          inputTokens,
          cacheReadTokens,
          cacheWriteTokens,
          outputTokens,
          totalTokens,
          requests: 1,
        });
      }
    }

    return allSamples;
  }

  async query(sources, rawQuery = {}) {
    const now = typeof rawQuery.now === 'number' && Number.isFinite(rawQuery.now) ? rawQuery.now : Date.now();
    const scope = rawQuery.scope === 'dsh' ? 'dsh' : 'all';
    const category = ['native', 'acp'].includes(rawQuery.category) ? rawQuery.category : 'all';
    const range = ['today', '7d', '30d', 'month', 'all'].includes(rawQuery.range) ? rawQuery.range : '30d';
    const tzOffset = typeof rawQuery.tzOffsetMinutes === 'number' && Number.isFinite(rawQuery.tzOffsetMinutes) ? rawQuery.tzOffsetMinutes : undefined;
    const todayKey = formatDateKey(now, tzOffset);
    const currentMonth = todayKey.slice(0, 7);
    const month = typeof rawQuery.month === 'string' && MONTH_RE.test(rawQuery.month) ? rawQuery.month : currentMonth;
    const sourceFilter = typeof rawQuery.source === 'string' && rawQuery.source.trim() && rawQuery.source !== 'all' ? rawQuery.source.trim() : 'all';

    const labelOf = (id) => DEFAULT_SOURCE_LABELS[id] ?? id;

    const allSamples = await this.collectAllSamples(sources);
    const scopedSamples = scope === 'dsh' ? allSamples.filter(s => s.fromDsh) : allSamples;

    const monthSet = new Set([currentMonth]);
    const sourceMetaMap = new Map();
    for (const s of scopedSamples) {
      monthSet.add(formatMonthKey(s.timestampMs, tzOffset));
      if (!sourceMetaMap.has(s.source)) {
        sourceMetaMap.set(s.source, { id: s.source, label: labelOf(s.source), category: s.category });
      }
    }

    let startDateKey = null;
    let endDateKey = null;
    if (range === 'today') {
      startDateKey = todayKey;
      endDateKey = todayKey;
    } else if (range === '7d') {
      startDateKey = addDaysToDateKey(todayKey, -6);
      endDateKey = todayKey;
    } else if (range === '30d') {
      startDateKey = addDaysToDateKey(todayKey, -29);
      endDateKey = todayKey;
    } else if (range === 'month') {
      startDateKey = `${month}-01`;
      const lastDay = `${month}-${pad2(daysInMonth(month))}`;
      endDateKey = month === currentMonth && todayKey < lastDay ? todayKey : lastDay;
    }

    const filtered = [];
    for (const s of scopedSamples) {
      if (category !== 'all' && s.category !== category) continue;
      if (sourceFilter !== 'all' && s.source !== sourceFilter) continue;
      const dateKey = formatDateKey(s.timestampMs, tzOffset);
      if (startDateKey && dateKey < startDateKey) continue;
      if (endDateKey && dateKey > endDateKey) continue;
      filtered.push({ ...s, dateKey });
    }

    let totalTokens = 0, inputTokens = 0, cacheReadTokens = 0, cacheWriteTokens = 0, outputTokens = 0, requests = 0;
    const totalSessions = new Set();
    const catAcc = {
      native: { category: 'native', totalTokens: 0, inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, requests: 0, sessions: new Set() },
      acp: { category: 'acp', totalTokens: 0, inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, requests: 0, sessions: new Set() },
    };
    const sourceAcc = new Map();
    const modelAcc = new Map();
    const dailyAcc = new Map();

    for (const s of filtered) {
      totalTokens += s.totalTokens;
      inputTokens += s.inputTokens;
      cacheReadTokens += s.cacheReadTokens;
      cacheWriteTokens += s.cacheWriteTokens;
      outputTokens += s.outputTokens;
      requests += s.requests;
      const sessionKey = `${s.source}\0${s.sessionId}`;
      totalSessions.add(sessionKey);

      const c = catAcc[s.category === 'native' ? 'native' : 'acp'];
      c.totalTokens += s.totalTokens;
      c.inputTokens += s.inputTokens;
      c.cacheReadTokens += s.cacheReadTokens;
      c.cacheWriteTokens += s.cacheWriteTokens;
      c.outputTokens += s.outputTokens;
      c.requests += s.requests;
      c.sessions.add(sessionKey);

      let srcRow = sourceAcc.get(s.source);
      if (!srcRow) {
        srcRow = {
          source: s.source, label: labelOf(s.source), category: s.category,
          totalTokens: 0, inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0,
          requests: 0, sessions: new Set(), models: new Set(),
        };
        sourceAcc.set(s.source, srcRow);
      }
      srcRow.totalTokens += s.totalTokens;
      srcRow.inputTokens += s.inputTokens;
      srcRow.cacheReadTokens += s.cacheReadTokens;
      srcRow.cacheWriteTokens += s.cacheWriteTokens;
      srcRow.outputTokens += s.outputTokens;
      srcRow.requests += s.requests;
      srcRow.sessions.add(s.sessionId);
      srcRow.models.add(`${s.provider}/${s.model}`);

      const mKey = `${s.source}\0${s.provider}\0${s.model}`;
      let mRow = modelAcc.get(mKey);
      if (!mRow) {
        mRow = {
          source: s.source, sourceLabel: labelOf(s.source), category: s.category,
          provider: s.provider, model: s.model,
          totalTokens: 0, inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0,
          requests: 0, sessions: new Set(),
        };
        modelAcc.set(mKey, mRow);
      }
      mRow.totalTokens += s.totalTokens;
      mRow.inputTokens += s.inputTokens;
      mRow.cacheReadTokens += s.cacheReadTokens;
      mRow.cacheWriteTokens += s.cacheWriteTokens;
      mRow.outputTokens += s.outputTokens;
      mRow.requests += s.requests;
      mRow.sessions.add(s.sessionId);

      let dRow = dailyAcc.get(s.dateKey);
      if (!dRow) {
        dRow = { date: s.dateKey, totalTokens: 0, inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, requests: 0, bySource: {} };
        dailyAcc.set(s.dateKey, dRow);
      }
      dRow.totalTokens += s.totalTokens;
      dRow.inputTokens += s.inputTokens;
      dRow.cacheReadTokens += s.cacheReadTokens;
      dRow.cacheWriteTokens += s.cacheWriteTokens;
      dRow.outputTokens += s.outputTokens;
      dRow.requests += s.requests;
      dRow.bySource[s.source] = (dRow.bySource[s.source] ?? 0) + s.totalTokens;
    }

    const byCategory = ['native', 'acp'].map(key => {
      const c = catAcc[key];
      return {
        category: key,
        totalTokens: c.totalTokens,
        inputTokens: c.inputTokens,
        cacheReadTokens: c.cacheReadTokens,
        cacheWriteTokens: c.cacheWriteTokens,
        outputTokens: c.outputTokens,
        cacheHitRate: hitRate(c.inputTokens, c.cacheReadTokens, c.cacheWriteTokens),
        requests: c.requests,
        sessions: c.sessions.size,
      };
    });

    const bySource = [...sourceAcc.values()]
      .map(s => ({
        source: s.source,
        label: s.label,
        category: s.category,
        totalTokens: s.totalTokens,
        inputTokens: s.inputTokens,
        cacheReadTokens: s.cacheReadTokens,
        cacheWriteTokens: s.cacheWriteTokens,
        outputTokens: s.outputTokens,
        cacheHitRate: hitRate(s.inputTokens, s.cacheReadTokens, s.cacheWriteTokens),
        requests: s.requests,
        sessions: s.sessions.size,
        modelsCount: s.models.size,
      }))
      .sort((a, b) => b.totalTokens - a.totalTokens || a.label.localeCompare(b.label));

    const byModel = [...modelAcc.values()]
      .map(m => ({
        source: m.source,
        sourceLabel: m.sourceLabel,
        category: m.category,
        provider: m.provider,
        model: m.model,
        totalTokens: m.totalTokens,
        inputTokens: m.inputTokens,
        cacheReadTokens: m.cacheReadTokens,
        cacheWriteTokens: m.cacheWriteTokens,
        outputTokens: m.outputTokens,
        cacheHitRate: hitRate(m.inputTokens, m.cacheReadTokens, m.cacheWriteTokens),
        requests: m.requests,
        sessions: m.sessions.size,
      }))
      .sort((a, b) => b.totalTokens - a.totalTokens || a.model.localeCompare(b.model));

    let daily;
    if (startDateKey && endDateKey) {
      daily = enumerateDateKeys(startDateKey, endDateKey).map(date => dailyAcc.get(date) ?? {
        date, totalTokens: 0, inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, requests: 0, bySource: {},
      });
    } else {
      const sortedDates = [...dailyAcc.keys()].sort();
      if (sortedDates.length >= 2) {
        const first = sortedDates[0], last = sortedDates[sortedDates.length - 1];
        const spanDays = Math.round((Date.parse(`${last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86_400_000);
        daily = spanDays <= 90
          ? enumerateDateKeys(first, last).map(date => dailyAcc.get(date) ?? {
            date, totalTokens: 0, inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, requests: 0, bySource: {},
          })
          : sortedDates.map(date => dailyAcc.get(date));
      } else {
        daily = sortedDates.map(date => dailyAcc.get(date));
      }
    }

    const availableMonths = [...monthSet].sort((a, b) => b.localeCompare(a));
    const availableSources = [...sourceMetaMap.values()].sort((a, b) => {
      if (a.id === 'dsh-native' && b.id !== 'dsh-native') return -1;
      if (b.id === 'dsh-native' && a.id !== 'dsh-native') return 1;
      const aTokens = sourceAcc.get(a.id)?.totalTokens ?? 0;
      const bTokens = sourceAcc.get(b.id)?.totalTokens ?? 0;
      return bTokens - aTokens || a.label.localeCompare(b.label);
    });

    return {
      status: 'ok',
      scope,
      category,
      range,
      month,
      source: sourceFilter,
      generatedAt: now,
      availableSources,
      availableMonths,
      totals: {
        totalTokens,
        inputTokens,
        cacheReadTokens,
        cacheWriteTokens,
        outputTokens,
        cacheHitRate: hitRate(inputTokens, cacheReadTokens, cacheWriteTokens),
        requests,
        sessions: totalSessions.size,
      },
      byCategory,
      bySource,
      byModel,
      daily,
    };
  }
}
