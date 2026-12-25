import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import * as zlib from 'node:zlib';
import {
  TokenUsageCollector,
  parseAntigravityTranscript,
  parseClaudeSessionJsonl,
  parseCodexSessionJsonl,
  parseDshSessionJsonl,
} from '../lib/collector.js';
import { handleRpc, normalizeQuery, renderUsageText, usageTool } from '../index.js';

test('parseDshSessionJsonl separates DSH native models from external Harness events', () => {
  const lines = [
    JSON.stringify({ type: 'session', version: 4, id: 'session-mix-1', createdAt: 1798168496500 }),
    JSON.stringify({
      type: 'assistant/message',
      time: Date.parse('2026-12-24T08:00:00Z'),
      data: {
        message: { source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' } },
        usage: { inputTokens: 1000, cacheReadTokens: 9000, cacheWriteTokens: 0, outputTokens: 200 },
      },
    }),
    JSON.stringify({
      type: 'assistant/message',
      time: Date.parse('2026-12-24T08:01:00Z'),
      data: {
        message: { source: { kind: 'model', provider: 'gemini', model: 'gemini-4-neon' } },
        usage: { inputTokens: 500, cacheReadTokens: 1500, cacheWriteTokens: 0, outputTokens: 100 },
      },
    }),
    // External harness turn written by dsh-harness-provider
    JSON.stringify({
      type: 'assistant/message',
      time: Date.parse('2026-12-24T08:02:00Z'),
      data: {
        message: { source: { provider: 'pi', model: 'pi-pro' } },
        usage: { inputTokens: 300, cacheReadTokens: 700, cacheWriteTokens: 50, outputTokens: 80 },
      },
    }),
    // Surface-less assistant/attempt usage record after external harness turn belongs to that harness, not dsh-native
    JSON.stringify({
      type: 'assistant/attempt',
      time: Date.parse('2026-12-24T08:03:00Z'),
      data: {
        stream: [{ time: Date.parse('2026-12-24T08:03:00Z'), chunk: { type: 'usage', usage: { inputTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 20 } } }],
      },
    }),
  ].join('\n');

  const parsed = parseDshSessionJsonl(lines, 'fallback', 0);
  assert.equal(parsed.sessionId, 'session-mix-1');
  assert.equal(parsed.nativeSamples.length, 2);
  assert.equal(parsed.externalSamples.length, 2);
  assert.equal(parsed.nativeSamples[0].provider, 'deepseek-official');
  assert.equal(parsed.nativeSamples[0].totalTokens, 10200);
  assert.equal(parsed.nativeSamples[1].provider, 'gemini');
  assert.equal(parsed.nativeSamples[1].totalTokens, 2100);
  assert.equal(parsed.externalSamples[0].source, 'pi');
  assert.equal(parsed.externalSamples[0].cacheWriteTokens, 50);
  assert.equal(parsed.externalSamples[0].totalTokens, 1130);
  assert.equal(parsed.externalSamples[1].source, 'pi');
  assert.equal(parsed.externalSamples[1].totalTokens, 120);

  // Surface-less attempt in a bound external session with no request/header must stay external
  const boundOnly = parseDshSessionJsonl([
    JSON.stringify({ type: 'session', version: 4, id: 'session-ext-only' }),
    JSON.stringify({
      type: 'assistant/attempt',
      time: Date.parse('2026-12-24T08:05:00Z'),
      data: { stream: [{ chunk: { type: 'usage', usage: { inputTokens: 500, outputTokens: 50 } } }] },
    }),
  ].join('\n'), 'session-ext-only', 0, undefined, 'antigravity');
  assert.equal(boundOnly.nativeSamples.length, 0);
  assert.equal(boundOnly.externalSamples.length, 1);
  assert.equal(boundOnly.externalSamples[0].source, 'antigravity');
});

test('parseAntigravityTranscript, parseClaudeSessionJsonl, and parseCodexSessionJsonl handle deduplication and edge cases', () => {
  const agy = parseAntigravityTranscript([
    JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-24T10:00:00Z', model: 'gemini-4-neon-high', input_tokens: 1000, cache_read_tokens: 4000, output_tokens: 200 }),
    JSON.stringify({ step_index: 2, type: 'CHECKPOINT', created_at: '2026-12-24T10:05:00Z', input_tokens: 300, cache_read_tokens: 5000, output_tokens: 150 }),
  ].join('\n'), 'conv-1', 0);
  assert.equal(agy.length, 2);
  assert.equal(agy[1].model, 'gemini-4-neon-high');
  assert.equal(agy[0].totalTokens + agy[1].totalTokens, 10650);

  const claude = parseClaudeSessionJsonl([
    JSON.stringify({ type: 'assistant', timestamp: '2026-12-24T11:00:00Z', sessionId: 'c1', message: { id: 'm1', model: 'claude-opus-5-5', usage: { input_tokens: 10, cache_read_input_tokens: 900, cache_creation_input_tokens: 100, output_tokens: 40 } } }),
    JSON.stringify({ type: 'assistant', timestamp: '2026-12-24T11:00:01Z', sessionId: 'c1', message: { id: 'm1', model: 'claude-opus-5-5', usage: { input_tokens: 10, cache_read_input_tokens: 900, cache_creation_input_tokens: 100, output_tokens: 120 } } }),
    JSON.stringify({ type: 'assistant', timestamp: '2026-12-24T11:01:00Z', sessionId: 'c1', message: { id: 'm2', model: '<synthetic>', usage: { input_tokens: 999, output_tokens: 999 } } }),
  ].join('\n'), 'claude-code', 'fb', 0);
  assert.equal(claude.length, 1);
  assert.equal(claude[0].outputTokens, 120);
  assert.equal(claude[0].totalTokens, 1130);

  const codex = parseCodexSessionJsonl([
    JSON.stringify({ type: 'session_meta', timestamp: '2026-12-24T08:00:00Z', payload: { id: 'cx-1' } }),
    JSON.stringify({ type: 'turn_context', timestamp: '2026-12-24T08:00:01Z', payload: { model: 'gpt-6.2-sol' } }),
    JSON.stringify({ type: 'event_msg', timestamp: '2026-12-24T08:00:10Z', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 1000, cached_input_tokens: 400, output_tokens: 100, total_tokens: 1100 } } } }),
    JSON.stringify({ type: 'event_msg', timestamp: '2026-12-24T08:00:11Z', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 1000, cached_input_tokens: 400, output_tokens: 100, total_tokens: 1100 } } } }),
    JSON.stringify({ type: 'event_msg', timestamp: '2026-12-24T08:01:00Z', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 2500, cached_input_tokens: 1600, output_tokens: 180, total_tokens: 2680 } } } }),
  ].join('\n'), 'codex', 'fb', 0);
  assert.equal(codex.length, 2);
  assert.equal(codex[0].inputTokens, 600);
  assert.equal(codex[1].inputTokens, 300);
  assert.equal(codex[1].cacheReadTokens, 1200);
});

test('TokenUsageCollector merges zstd DSH native sessions, native CLI logs, and fallback reports without double-counting', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-token-usage-full-'));
  try {
    const dshSessionsDir = join(root, 'dsh-sessions');
    const bindingsRoot = join(root, 'bindings');
    const agyBrain = join(root, 'agy-brain');
    const claudeDir = join(root, 'claude');
    const codexDir = join(root, 'codex');

    await mkdir(join(dshSessionsDir, 'ws1', 'session-native-1'), { recursive: true });
    await mkdir(join(dshSessionsDir, 'ws1', 'session-agy-1'), { recursive: true });
    await mkdir(join(dshSessionsDir, 'ws1', 'session-pi-1'), { recursive: true });
    await mkdir(bindingsRoot, { recursive: true });
    await mkdir(join(agyBrain, 'agy-dsh-1', '.system_generated', 'logs'), { recursive: true });
    await mkdir(join(agyBrain, 'agy-cli-1', '.system_generated', 'logs'), { recursive: true });
    await mkdir(join(claudeDir, 'projects', 'p1'), { recursive: true });
    await mkdir(join(codexDir, 'sessions', '2026', '12', '24'), { recursive: true });

    const writeMaybeZstd = async (dir, content) => {
      if (typeof zlib.zstdCompressSync === 'function') {
        await writeFile(join(dir, 'session.v4.jsonl.zstd'), zlib.zstdCompressSync(Buffer.from(content, 'utf8')));
      } else {
        await writeFile(join(dir, 'session.v4.jsonl'), content, 'utf8');
      }
    };

    // 1. DSH native session (compressed zstd): 2000 tokens
    await writeMaybeZstd(join(dshSessionsDir, 'ws1', 'session-native-1'), [
      JSON.stringify({ type: 'session', version: 4, id: 'session-native-1', createdAt: Date.parse('2026-12-24T01:00:00Z') }),
      JSON.stringify({
        type: 'assistant/message',
        time: Date.parse('2026-12-24T02:00:00Z'),
        data: {
          message: { source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' } },
          usage: { inputTokens: 300, cacheReadTokens: 1500, cacheWriteTokens: 0, outputTokens: 200 },
        },
      }),
    ].join('\n'));

    // 2. DSH session running Antigravity (appears in zstd session, .reports, AND native agy transcript — must only count ONCE: 1200)
    await writeMaybeZstd(join(dshSessionsDir, 'ws1', 'session-agy-1'), [
      JSON.stringify({ type: 'session', version: 4, id: 'session-agy-1', createdAt: Date.parse('2026-12-24T03:00:00Z') }),
      JSON.stringify({
        type: 'assistant/message',
        time: Date.parse('2026-12-24T04:00:30Z'),
        data: {
          message: { source: { provider: 'antigravity', model: 'Gemini Neon' } },
          usage: { inputTokens: 200, cacheReadTokens: 800, cacheWriteTokens: 0, outputTokens: 200 },
        },
      }),
    ].join('\n'));
    const agyHash = createHash('sha256').update('session-agy-1').digest('hex');
    await writeFile(join(bindingsRoot, `${agyHash}.json`), JSON.stringify({
      version: 1, sessionId: 'session-agy-1', harness: 'antigravity', cwd: '/tmp', locked: false,
      nativeRef: { harnessId: 'antigravity', nativeSessionId: 'agy-dsh-1', formatVersion: 1 },
    }));
    await writeFile(join(bindingsRoot, `${agyHash}.json.reports`), JSON.stringify([
      { turn: 1, harness: 'antigravity', model: 'Gemini Neon', started: Date.parse('2026-12-24T04:00:00Z'), ended: Date.parse('2026-12-24T04:00:30Z'), tokens: 1200, cached: 800 },
    ]));
    await writeFile(join(agyBrain, 'agy-dsh-1', '.system_generated', 'logs', 'transcript.jsonl'),
      JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-24T04:00:30Z', model: 'gemini-4-neon-high', input_tokens: 200, cache_read_tokens: 800, output_tokens: 200 }) + '\n');

    // 3. Standalone CLI Antigravity session in November: 600 tokens
    await writeFile(join(agyBrain, 'agy-cli-1', '.system_generated', 'logs', 'transcript.jsonl'),
      JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-11-15T12:00:00Z', model: 'gemini-4-neon-low', input_tokens: 500, cache_read_tokens: 0, output_tokens: 100 }) + '\n');

    // 4. Standalone CLI Claude Code session: 1050 tokens
    await writeFile(join(claudeDir, 'projects', 'p1', 'claude-cli-1.jsonl'),
      JSON.stringify({
        type: 'assistant', timestamp: '2026-12-24T06:00:00Z', sessionId: 'claude-cli-1',
        message: { id: 'm1', model: 'claude-opus-5-5', usage: { input_tokens: 100, cache_read_input_tokens: 700, cache_creation_input_tokens: 200, output_tokens: 50 } },
      }) + '\n');

    // 5. DSH Pi session (only in DSH zstd session file, no native CLI log): 500 tokens
    await writeMaybeZstd(join(dshSessionsDir, 'ws1', 'session-pi-1'), [
      JSON.stringify({ type: 'session', version: 4, id: 'session-pi-1', createdAt: Date.parse('2026-12-24T05:00:00Z') }),
      JSON.stringify({
        type: 'assistant/message',
        time: Date.parse('2026-12-24T05:01:00Z'),
        data: {
          message: { source: { provider: 'pi', model: 'pi-pro' } },
          usage: { inputTokens: 150, cacheReadTokens: 250, cacheWriteTokens: 20, outputTokens: 80 },
        },
      }),
    ].join('\n'));

    const collector = new TokenUsageCollector();
    const sources = {
      dshSessionsDir,
      bindingsRoot,
      antigravityBrainDirs: [agyBrain],
      claudeDirs: [{ harnessId: 'claude-code', dir: claudeDir }],
      codexDirs: [{ harnessId: 'codex', dir: codexDir }],
    };
    const now = Date.parse('2026-12-24T12:00:00Z');

    // All sources, all time: native(2000) + agy-dsh(1200) + agy-cli(600) + claude-cli(1050) + pi(500) = 5350
    const all = await collector.query(sources, { scope: 'all', range: 'all', tzOffsetMinutes: 0, now });
    assert.equal(all.totals.totalTokens, 5350);
    assert.equal(all.byCategory.find(c => c.category === 'native')?.totalTokens, 2000);
    assert.equal(all.byCategory.find(c => c.category === 'acp')?.totalTokens, 3350);
    assert.deepEqual(all.availableMonths, ['2026-12', '2026-11']);

    // DSH sessions only: native(2000) + agy-dsh(1200) + pi(500) = 3700
    const dshOnly = await collector.query(sources, { scope: 'dsh', range: 'all', tzOffsetMinutes: 0, now });
    assert.equal(dshOnly.totals.totalTokens, 3700);
    assert.equal(dshOnly.bySource.some(s => s.source === 'claude-code'), false);

    // Native only
    const nativeOnly = await collector.query(sources, { scope: 'all', category: 'native', range: 'today', tzOffsetMinutes: 0, now });
    assert.equal(nativeOnly.totals.totalTokens, 2000);
    assert.equal(nativeOnly.byModel[0].provider, 'deepseek-official');
    assert.equal(nativeOnly.byModel[0].model, 'deepseek-flash');

    // ACP only in November
    const novAcp = await collector.query(sources, { scope: 'all', category: 'acp', range: 'month', month: '2026-11', tzOffsetMinutes: 0, now });
    assert.equal(novAcp.totals.totalTokens, 600);
    assert.equal(novAcp.daily.length, 30);

    // RPC owner-only auth & agent tool rendering
    const denied = await handleRpc({}, 'summary', {}, undefined, { principal: { kind: 'guest' } }, { collector, sources });
    assert.equal(denied.ok, false);
    assert.equal(denied.error.code, 'dsh-token-usage/forbidden');

    const okRpc = await handleRpc({}, 'summary', { scope: 'all', range: 'today', tzOffsetMinutes: 0 }, undefined, { principal: { kind: 'owner' } }, { collector, sources });
    assert.equal(okRpc.ok, true);

    const badRpc = await handleRpc({}, 'summary', { range: 'invalid' }, undefined, { principal: { kind: 'owner' } }, { collector, sources });
    assert.equal(badRpc.ok, false);
    assert.equal(badRpc.error.code, 'dsh-token-usage/bad-request');

    const tool = usageTool({ collector, sources });
    const toolVal = await tool.execute({ scope: 'all', range: 'all' });
    const rendered = renderUsageText(toolVal);
    assert.match(rendered, /Total tokens: 5,350/);
    assert.match(rendered, /deepseek-flash/);
    assert.match(rendered, /gemini-4-neon-high/);
    assert.match(rendered, /claude-opus-5-5/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('normalizeQuery validates parameters strictly', () => {
  assert.deepEqual(normalizeQuery({}), { scope: 'all', category: 'all', range: '30d', source: 'all' });
  assert.throws(() => normalizeQuery({ scope: 'bad' }));
  assert.throws(() => normalizeQuery({ month: '2026-13' }));
  assert.throws(() => normalizeQuery({ tzOffsetMinutes: 9999 }));
});

test('client.js registers settings section by default and dynamically toggles sidebar.panellist', async () => {
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
  let loadedModule = null;
  const storage = new Map();
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(entry) { loadedModule = entry; },
      },
      localStorage: {
        getItem: k => storage.get(k) ?? null,
        setItem: (k, v) => storage.set(k, String(v)),
        removeItem: k => storage.delete(k),
      },
    },
    document: {
      createElement: () => ({ setAttribute() {}, remove() {}, textContent: '' }),
      head: { append() {} },
    },
    Intl,
    Date,
    Set,
    Map,
    Math,
    Number,
    String,
    Boolean,
    Object,
    Array,
  };
  runInNewContext(source, sandbox);
  assert.equal(loadedModule.id, '@songtianlun/dsh-token-usage');

  const fakeReact = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useCallback: fn => fn,
    useEffect: () => {},
    useMemo: fn => fn(),
    useRef: v => ({ current: v }),
    useState: init => [typeof init === 'function' ? init() : init, () => {}],
  };
  const plugin = loadedModule.factory(() => fakeReact);
  const registrations = [];
  let sidebarRegistered = false;
  let injectedSidebarStore = null;

  const ctx = {
    effect: fn => fn(),
    locale: {
      register: () => () => {},
      bind: () => key => key,
    },
    on: () => () => {},
    connection: {
      rpc: { call: async () => ({ ok: true, value: null }) },
    },
    slots: {
      inject: (_name, cb) => cb(),
      register: (meta) => {
        registrations.push(meta.name);
        if (meta.name === 'settings.section') injectedSidebarStore = meta.inject().showInSidebarStore;
        if (meta.name === 'sidebar.panellist') sidebarRegistered = true;
        return () => {
          if (meta.name === 'sidebar.panellist') sidebarRegistered = false;
        };
      },
    },
  };

  plugin.apply(ctx);
  assert.equal(registrations.includes('settings.section'), true);
  assert.equal(registrations.includes('settings.section.icon'), true);
  assert.equal(registrations.includes('main'), true);
  assert.equal(sidebarRegistered, false, 'sidebar entry must be off by default');

  injectedSidebarStore.set(true);
  assert.equal(sidebarRegistered, true, 'toggling on registers sidebar entry');
  assert.equal(storage.get('dsh:token-usage:show-in-sidebar'), 'true');

  injectedSidebarStore.set(false);
  assert.equal(sidebarRegistered, false, 'toggling off removes sidebar entry');
});
