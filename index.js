/**
 * Host half of `dsh-token-usage`:
 * - Owner-only RPC channel `/dsh-token-usage` for the Settings / optional sidebar dashboard
 * - Read-only agent tool `token_usage` for querying native DSH and ACP/CLI token usage in chat
 */

import { TokenUsageCollector, resolveDefaultSources } from './lib/collector.js';

export const CHANNEL = '/dsh-token-usage';
export const TOOL_NAME = 'token_usage';
export const ERROR_PREFIX = 'dsh-token-usage/';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const VALID_SCOPES = new Set(['all', 'dsh']);
const VALID_CATEGORIES = new Set(['all', 'native', 'acp']);
const VALID_RANGES = new Set(['today', '7d', '30d', 'month', 'all']);

export class UsageError extends Error {
  constructor(code, message, kind = 'error') {
    super(message);
    this.name = 'UsageError';
    this.code = code;
    this.kind = kind;
  }
}

export function normalizeQuery(raw) {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const scope = input.scope === undefined ? 'all' : String(input.scope).trim();
  if (!VALID_SCOPES.has(scope)) {
    throw new UsageError('bad-request', 'Invalid scope: expected "all" or "dsh".', 'input');
  }
  const category = input.category === undefined ? 'all' : String(input.category).trim();
  if (!VALID_CATEGORIES.has(category)) {
    throw new UsageError('bad-request', 'Invalid category: expected "all", "native", or "acp".', 'input');
  }
  const range = input.range === undefined ? '30d' : String(input.range).trim();
  if (!VALID_RANGES.has(range)) {
    throw new UsageError('bad-request', 'Invalid range: expected "today", "7d", "30d", "month", or "all".', 'input');
  }
  let month;
  if (input.month !== undefined && input.month !== null && input.month !== '') {
    const text = String(input.month).trim();
    if (!MONTH_RE.test(text)) {
      throw new UsageError('bad-request', 'Invalid month: expected YYYY-MM format.', 'input');
    }
    month = text;
  }
  let source = 'all';
  if (input.source !== undefined && input.source !== null && input.source !== '') {
    const text = String(input.source).trim();
    if (text.length > 100) {
      throw new UsageError('bad-request', 'Invalid source filter.', 'input');
    }
    source = text;
  }
  let tzOffsetMinutes;
  if (input.tzOffsetMinutes !== undefined && input.tzOffsetMinutes !== null) {
    const num = Number(input.tzOffsetMinutes);
    if (!Number.isInteger(num) || num < -840 || num > 840) {
      throw new UsageError('bad-request', 'Invalid tzOffsetMinutes.', 'input');
    }
    tzOffsetMinutes = num;
  }
  return {
    scope,
    category,
    range,
    ...(month ? { month } : {}),
    source,
    ...(tzOffsetMinutes !== undefined ? { tzOffsetMinutes } : {}),
  };
}

function rpcFailure(error) {
  if (error instanceof UsageError) {
    return { code: `${ERROR_PREFIX}${error.code}`, message: error.message, details: { kind: error.kind } };
  }
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError') {
    return { code: `${ERROR_PREFIX}cancelled`, message: 'The request was cancelled.', details: { kind: 'cancelled' } };
  }
  console.error('[dsh-token-usage] request failed:', error instanceof Error ? error.message : 'unknown error');
  return { code: `${ERROR_PREFIX}internal`, message: 'Failed to read token usage.', details: { kind: 'internal' } };
}

export async function handleRpc(_ctx, method, payload, signal, peer, deps = {}) {
  if (peer?.principal?.kind !== 'owner') {
    return {
      ok: false,
      error: {
        code: `${ERROR_PREFIX}forbidden`,
        message: 'Only the owner may read local token usage.',
        details: { kind: 'auth' },
      },
    };
  }
  if (method !== 'summary') {
    return {
      ok: false,
      error: {
        code: `${ERROR_PREFIX}bad-request`,
        message: 'Unknown token usage operation.',
        details: { kind: 'input' },
      },
    };
  }
  try {
    if (signal?.aborted) {
      const err = new Error('Aborted');
      err.name = 'AbortError';
      throw err;
    }
    const query = normalizeQuery(payload);
    const collector = deps.collector ?? sharedCollector;
    const sources = deps.sources ?? resolveDefaultSources(process.env);
    const value = await collector.query(sources, query);
    return { ok: true, value };
  } catch (error) {
    return { ok: false, error: rpcFailure(error) };
  }
}

export function renderUsageText(summary) {
  if (!summary || summary.status !== 'ok') return 'No token usage data available.';
  const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');
  const pct = (r) => `${((Number(r) || 0) * 100).toFixed(1)}%`;
  const rangeLabel = summary.range === 'month' ? `month ${summary.month}` : summary.range;
  const scopeLabel = summary.scope === 'dsh' ? 'DSH sessions only' : 'All sources (DSH + local CLI)';
  const lines = [
    `Token usage summary (${rangeLabel} · ${scopeLabel}${summary.source !== 'all' ? ` · source=${summary.source}` : ''}${summary.category !== 'all' ? ` · category=${summary.category}` : ''})`,
    `Total tokens: ${fmt(summary.totals.totalTokens)} (uncached input ${fmt(summary.totals.inputTokens)}, cache read ${fmt(summary.totals.cacheReadTokens)}, cache write ${fmt(summary.totals.cacheWriteTokens)}, output ${fmt(summary.totals.outputTokens)})`,
    `Cache hit rate: ${pct(summary.totals.cacheHitRate)} | Requests: ${fmt(summary.totals.requests)} | Sessions: ${fmt(summary.totals.sessions)}`,
  ];

  if (summary.bySource?.length) {
    lines.push('', 'By source:');
    for (const s of summary.bySource) {
      lines.push(`- ${s.label} [${s.category}]: ${fmt(s.totalTokens)} tokens (in ${fmt(s.inputTokens)}, cache read ${fmt(s.cacheReadTokens)}, cache write ${fmt(s.cacheWriteTokens)}, out ${fmt(s.outputTokens)}, hit ${pct(s.cacheHitRate)}, ${fmt(s.requests)} reqs, ${fmt(s.sessions)} sessions)`);
    }
  }

  if (summary.byModel?.length) {
    lines.push('', 'Top models:');
    for (const m of summary.byModel.slice(0, 15)) {
      const providerTag = m.source === 'dsh-native' && m.provider ? `${m.sourceLabel}/${m.provider}` : m.sourceLabel;
      lines.push(`- ${providerTag} · ${m.model}: ${fmt(m.totalTokens)} tokens (in ${fmt(m.inputTokens)}, cache read ${fmt(m.cacheReadTokens)}, cache write ${fmt(m.cacheWriteTokens)}, out ${fmt(m.outputTokens)}, hit ${pct(m.cacheHitRate)}, ${fmt(m.requests)} reqs)`);
    }
  }

  const activeDays = (summary.daily ?? []).filter(d => d.totalTokens > 0);
  if (activeDays.length) {
    lines.push('', 'Recent active days (local date):');
    for (const d of activeDays.slice(-14)) {
      lines.push(`- ${d.date}: ${fmt(d.totalTokens)} tokens (${fmt(d.requests)} reqs)`);
    }
  }
  return lines.join('\n');
}

export function usageTool(deps = {}) {
  return {
    name: TOOL_NAME,
    description: 'Read local token usage statistics across DSH native models (DeepSeek, Gemini, etc.) and external ACP/CLI harnesses (Antigravity/agy, Claude Code, Codex, Pi, OpenCode, WorkBuddy, Devin). Supports scope ("all" vs "dsh"), category ("all", "native", "acp"), time range ("today", "7d", "30d", "month", "all"), optional YYYY-MM month, and source filter.',
    parameters: {
      type: 'object',
      properties: {
        scope: {
          type: 'string',
          enum: ['all', 'dsh'],
          description: 'Data scope: "all" merges DSH native, DSH external sessions, and standalone local CLI logs (deduplicated); "dsh" counts only sessions run inside DSH. Defaults to "all".',
        },
        category: {
          type: 'string',
          enum: ['all', 'native', 'acp'],
          description: 'Filter by "native" (DSH native models), "acp" (external ACP/CLI harnesses), or "all". Defaults to "all".',
        },
        range: {
          type: 'string',
          enum: ['today', '7d', '30d', 'month', 'all'],
          description: 'Time window in local timezone. Defaults to "30d".',
        },
        month: {
          type: 'string',
          pattern: '^\\d{4}-(0[1-9]|1[0-2])$',
          description: 'Target month in YYYY-MM format when range is "month". Defaults to the current month.',
        },
        source: {
          type: 'string',
          description: 'Optional source filter such as "dsh-native", "antigravity", "claude-code", "codex", "pi", or "all".',
        },
      },
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render(_args, value) {
        return [{ type: 'text', text: renderUsageText(value) }];
      },
    },
    host: 'independent',
    isConcurrencySafe: () => true,
    timeoutMs: 30_000,
    async execute(args) {
      const query = normalizeQuery(args);
      const collector = deps.collector ?? sharedCollector;
      const sources = deps.sources ?? resolveDefaultSources(process.env);
      return collector.query(sources, query);
    },
  };
}

const sharedCollector = new TokenUsageCollector();

export function apply(ctx) {
  ctx.inject(['connection', 'webServer'], (scope) => {
    scope.connection.rpc.handle(CHANNEL, (method, payload, signal, peer) =>
      handleRpc(ctx, method, payload, signal, peer));
  });
  ctx.inject(['tools'], (scope) => {
    scope.effect(
      () => scope.tools.register(usageTool()),
      'dsh-token-usage: agent tool',
    );
  });
}
