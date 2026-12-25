/** Browser half of `dsh-token-usage`: zero-build DSH Settings + optional left-sidebar dashboard. */

window.__ModuleLoader__.load({
  id: '@songtianlun/dsh-token-usage',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const NS = 'dsh-token-usage'
    const CHANNEL = '/dsh-token-usage'
    const ERROR_PREFIX = 'dsh-token-usage/'
    const PANEL_ID = 'dsh-token-usage'
    const SIDEBAR_STORAGE_KEY = 'dsh:token-usage:show-in-sidebar'

    function readShowInSidebar() {
      try {
        return typeof window !== 'undefined' && window.localStorage?.getItem(SIDEBAR_STORAGE_KEY) === 'true'
      } catch {
        return false
      }
    }

    function writeShowInSidebar(value) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        if (value) window.localStorage.setItem(SIDEBAR_STORAGE_KEY, 'true')
        else window.localStorage.removeItem(SIDEBAR_STORAGE_KEY)
      } catch {}
    }

    const zh = {
      locale: 'zh-CN',
      panel: 'Token 用量',
      title: '全栈 Token 用量统计',
      subtitle: '统一汇总 DSH 原生模型与 Antigravity (agy)、Claude Code、Codex 等外部 ACP/CLI 用量',
      sidebarToggleTitle: '在左侧边栏显示入口',
      sidebarToggleDesc: '默认仅在设置页面查看；开启后将在左侧导航栏显示宽屏快捷入口。',
      scopeAll: '全部来源',
      scopeDsh: '仅 DSH 会话',
      catAll: '全部类型',
      catNative: '仅 DSH 原生',
      catAcp: '仅外部 ACP',
      rangeToday: '今日',
      range7d: '近 7 天',
      range30d: '近 30 天',
      rangeMonth: '按月',
      rangeAll: '全部',
      allSources: '全部工具',
      prevMonth: '上个月',
      nextMonth: '下个月',
      refresh: '刷新',
      refreshing: '刷新中…',
      loading: '正在统计本地会话与日志…',
      retry: '重试',
      kpiTotal: '总 Tokens',
      kpiCacheRate: '缓存命中率',
      kpiMix: '非缓存输入 / 输出',
      kpiActivity: '请求与会话',
      nativeTag: '原生',
      acpTag: 'ACP',
      sourceTitle: '按工具与来源分布',
      sourceHint: '点击任意一行可筛选下钻对应工具的模型与每日趋势',
      dailyTitle: '每日趋势（本地时区）',
      chartByType: '按 Token 类型',
      chartBySource: '按工具来源',
      modelsTitle: '按模型明细',
      colSource: '工具 / 提供商',
      colModel: '模型',
      colRequests: '请求数',
      colTotal: '总 Tokens',
      colInput: '非缓存输入',
      colCacheRead: '缓存读取',
      colCacheWrite: '缓存写入',
      colOutput: '输出',
      colHitRate: '命中率',
      inputLabel: '非缓存输入',
      cacheReadLabel: '缓存读取',
      cacheWriteLabel: '缓存写入',
      outputLabel: '输出',
      empty: '当前筛选范围内暂无 Token 使用记录。',
      errorTitle: '读取 Token 用量失败',
      errorNotice: '刷新失败，下方显示的是上一次成功加载的数据。',
      footnote: '「全部来源」自动融合 DSH 原生会话、本机 agy / Claude Code / Codex 原生日志及 DSH 外部 ACP 会话并按会话去重；每日按本地时区统计。',
      updatedAt: '更新于',
      nativeVsAcp: '原生 {native} · 外部 ACP {acp}',
      cacheReadWrite: '读取 {read} · 写入 {write}',
      inOutInline: '输入 {input} · 输出 {output}',
      sessionsCount: '{count} 个会话',
      requestsCount: '{count} 次请求',
      modelsCount: '{count} 个模型',
      dayReadout: '{date} · 总计 {total}（非缓存输入 {input} / 缓存读取 {cacheRead} / 缓存写入 {cacheWrite} / 输出 {output} · {requests} 次请求）',
      dshNativeLabel: 'DSH 原生',
    }

    const en = {
      locale: 'en-US',
      panel: 'Token usage',
      title: 'Unified Token Usage',
      subtitle: 'Track token consumption across DSH native models and external ACP/CLI harnesses (Antigravity/agy, Claude Code, Codex, and more)',
      sidebarToggleTitle: 'Show in left sidebar',
      sidebarToggleDesc: 'Hidden from the sidebar by default. Turn on to add a wide-screen shortcut in the left navigation.',
      scopeAll: 'All sources',
      scopeDsh: 'DSH sessions only',
      catAll: 'All types',
      catNative: 'DSH native',
      catAcp: 'External ACP',
      rangeToday: 'Today',
      range7d: '7 days',
      range30d: '30 days',
      rangeMonth: 'Monthly',
      rangeAll: 'All time',
      allSources: 'All tools',
      prevMonth: 'Previous month',
      nextMonth: 'Next month',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      loading: 'Scanning local sessions and logs…',
      retry: 'Retry',
      kpiTotal: 'Total tokens',
      kpiCacheRate: 'Cache hit rate',
      kpiMix: 'Uncached input / Output',
      kpiActivity: 'Requests & sessions',
      nativeTag: 'Native',
      acpTag: 'ACP',
      sourceTitle: 'By tool & source',
      sourceHint: 'Click any row to filter models and daily trends for that tool',
      dailyTitle: 'Daily trend (local time)',
      chartByType: 'By token type',
      chartBySource: 'By tool',
      modelsTitle: 'Per-model breakdown',
      colSource: 'Tool / Provider',
      colModel: 'Model',
      colRequests: 'Requests',
      colTotal: 'Total',
      colInput: 'Input',
      colCacheRead: 'Cache read',
      colCacheWrite: 'Cache write',
      colOutput: 'Output',
      colHitRate: 'Hit rate',
      inputLabel: 'Uncached input',
      cacheReadLabel: 'Cache read',
      cacheWriteLabel: 'Cache write',
      outputLabel: 'Output',
      empty: 'No token usage recorded for the selected filters.',
      errorTitle: 'Could not read token usage',
      errorNotice: 'Refresh failed; showing the last loaded data.',
      footnote: '"All sources" merges DSH native sessions, local agy / Claude Code / Codex logs, and DSH external ACP sessions without double-counting; dates use your local timezone.',
      updatedAt: 'Updated',
      nativeVsAcp: 'Native {native} · ACP {acp}',
      cacheReadWrite: 'Read {read} · Write {write}',
      inOutInline: 'Input {input} · Output {output}',
      sessionsCount: '{count} sessions',
      requestsCount: '{count} reqs',
      modelsCount: '{count} models',
      dayReadout: '{date} · Total {total} (Input {input} / Cache read {cacheRead} / Cache write {cacheWrite} / Output {output} · {requests} reqs)',
      dshNativeLabel: 'DSH Native',
    }

    const SOURCE_COLORS = {
      'dsh-native': '#2563eb',
      antigravity: '#6366f1',
      'claude-code': '#d97757',
      codex: '#10a37f',
      pi: '#8b5cf6',
      opencode: '#0284c7',
      workbuddy: '#f59e0b',
      devin: '#e11d48',
    }
    const FALLBACK_COLORS = ['#0ea5e9', '#14b8a6', '#f97316', '#ec4899', '#84cc16', '#a855f7']
    const TYPE_COLORS = {
      input: '#3b82f6',
      cacheRead: '#10b981',
      cacheWrite: '#f59e0b',
      output: '#8b5cf6',
    }

    function colorForSource(id) {
      if (SOURCE_COLORS[id]) return SOURCE_COLORS[id]
      let hash = 0
      const str = String(id || '')
      for (let i = 0; i < str.length; i++) hash = (hash * 31 + str.charCodeAt(i)) >>> 0
      return FALLBACK_COLORS[hash % FALLBACK_COLORS.length]
    }

    const styles = `
.dtu-page { height: 100%; min-height: 0; overflow: auto; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); }
.dtu-content { max-width: calc(1040px + 2 * clamp(24px, 4vw, 48px)); margin: 0 auto; padding: 28px clamp(24px, 4vw, 48px) 48px; box-sizing: border-box; }
html[data-platform='darwin'] .dtu-content { padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px)); }
@media (max-width: 767px) { .dtu-content { padding: 20px 16px 32px; } }
.dtu-page.dtu-embedded { height: auto; overflow: visible; background: transparent; }
.dtu-page.dtu-embedded .dtu-content { max-width: none; margin: 0; padding: 0 0 20px; }
html[data-platform='darwin'] .dtu-page.dtu-embedded .dtu-content { padding-top: 0; }
.dtu-page.dtu-embedded .dtu-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.dtu-page.dtu-embedded .dtu-table { font-size: 12px; }
.dtu-page.dtu-embedded .dtu-table th, .dtu-page.dtu-embedded .dtu-table td { padding: 8px 8px; }
@media (max-width: 520px) { .dtu-page.dtu-embedded .dtu-cards { grid-template-columns: 1fr; } }
.dtu-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 18px; }
.dtu-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 600; }
.dtu-subtitle { margin: 4px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }
.dtu-prefCard { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 16px; padding: 12px 16px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
.dtu-prefText { min-width: 0; }
.dtu-prefTitle { font-size: 13px; line-height: 20px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.dtu-prefDesc { margin-top: 2px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dtu-switch { position: relative; flex: none; width: 38px; height: 22px; padding: 0; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-layer-2); cursor: pointer; transition: background .15s, border-color .15s; box-sizing: border-box; }
.dtu-switch[aria-checked='true'] { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.dtu-switchThumb { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0, 0, 0, .2); transition: transform .15s; }
.dtu-switch[aria-checked='true'] .dtu-switchThumb { transform: translateX(16px); }
.dtu-switch:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dtu-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; margin-bottom: 12px; }
.dtu-segGroup { display: inline-flex; padding: 2px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-layer-2); gap: 2px; }
.dtu-segBtn { height: 26px; padding: 0 10px; border: 0; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; line-height: 18px; cursor: pointer; white-space: nowrap; }
.dtu-segBtn:hover { color: var(--dsw-alias-label-primary); }
.dtu-segBtn[aria-pressed='true'] { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-weight: 600; box-shadow: 0 1px 2px rgba(0, 0, 0, .06); }
.dtu-btn { display: inline-flex; align-items: center; justify-content: center; min-width: 30px; height: 30px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12.5px; line-height: 18px; cursor: pointer; box-sizing: border-box; }
.dtu-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.dtu-btn:disabled { opacity: .5; cursor: default; }
.dtu-monthNav { display: inline-flex; align-items: center; gap: 4px; }
.dtu-monthBtn { width: 28px; height: 28px; padding: 0; font-size: 16px; line-height: 1; }
.dtu-select { height: 28px; padding: 0 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12.5px; }
.dtu-pills { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 18px; }
.dtu-pill { display: inline-flex; align-items: center; gap: 6px; height: 27px; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; cursor: pointer; }
.dtu-pill:hover { border-color: var(--dsw-alias-border-l2); color: var(--dsw-alias-label-primary); }
.dtu-pill[aria-pressed='true'] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary); font-weight: 600; background: var(--dsw-alias-bg-layer-2); }
.dtu-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; display: inline-block; }
.dtu-cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 20px; }
@media (max-width: 820px) { .dtu-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 480px) { .dtu-cards { grid-template-columns: 1fr; } }
.dtu-card { min-width: 0; padding: 14px 16px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); box-sizing: border-box; }
.dtu-cardLabel { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.dtu-cardValue { margin-top: 4px; font-size: 22px; line-height: 28px; font-weight: 600; font-variant-numeric: tabular-nums; }
.dtu-cardAccent { color: var(--dsw-alias-state-success-primary); }
.dtu-cardHint { margin-top: 4px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 17px; font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtu-mixBar { display: flex; height: 6px; border-radius: 999px; overflow: hidden; background: var(--dsw-alias-bg-layer-2); margin-top: 8px; gap: 1px; }
.dtu-section { margin-top: 20px; padding: 16px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
.dtu-sectionHead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; margin-bottom: 12px; }
.dtu-sectionTitle { margin: 0; font-size: 14px; line-height: 22px; font-weight: 600; }
.dtu-sectionHint { margin: 2px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.dtu-sourceList { display: flex; flex-direction: column; gap: 8px; }
.dtu-sourceRow { display: flex; flex-direction: column; gap: 6px; padding: 11px 13px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); color: inherit; text-align: left; font: inherit; cursor: pointer; }
.dtu-sourceRow:hover { border-color: var(--dsw-alias-brand-primary); }
.dtu-sourceTop { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.dtu-sourceName { display: inline-flex; align-items: center; gap: 7px; font-weight: 600; font-size: 13px; }
.dtu-tag { font-size: 11px; font-weight: 500; padding: 1px 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }
.dtu-sourceTotal { font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; }
.dtu-progress { height: 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }
.dtu-progress > span { display: block; height: 100%; border-radius: 999px; }
.dtu-sourceMeta { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.dtu-legend { display: flex; flex-wrap: wrap; gap: 8px 14px; margin-bottom: 10px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.dtu-legendItem { display: inline-flex; align-items: center; gap: 5px; }
.dtu-readout { margin-bottom: 12px; padding: 8px 11px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); font-size: 12px; line-height: 18px; font-variant-numeric: tabular-nums; }
.dtu-chart { display: flex; align-items: flex-end; gap: 3px; height: 156px; padding-top: 6px; overflow-x: auto; }
.dtu-barCol { flex: 1 1 0; min-width: 14px; height: 100%; display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.dtu-barTrack { flex: 1; width: 100%; max-width: 26px; display: flex; align-items: flex-end; border-radius: 4px 4px 2px 2px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }
.dtu-barCol:hover .dtu-barTrack, .dtu-barCol.is-selected .dtu-barTrack { outline: 1.5px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dtu-barStack { width: 100%; display: flex; flex-direction: column; border-radius: 4px 4px 0 0; overflow: hidden; }
.dtu-barSeg { width: 100%; min-height: 1px; }
.dtu-barLabel { height: 14px; font-size: 10.5px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.dtu-tableWrap { overflow-x: auto; }
.dtu-table { width: 100%; border-collapse: collapse; font-size: 12.5px; line-height: 19px; }
.dtu-table th, .dtu-table td { padding: 8px 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); text-align: right; white-space: nowrap; }
.dtu-table th:nth-child(1), .dtu-table td:nth-child(1), .dtu-table th:nth-child(2), .dtu-table td:nth-child(2) { text-align: left; }
.dtu-table thead th { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 11.5px; font-weight: 500; }
.dtu-table tbody tr:last-child td { border-bottom: 0; }
.dtu-num { font-variant-numeric: tabular-nums; }
.dtu-strong { font-weight: 600; }
.dtu-sourceCell { display: inline-flex; align-items: center; gap: 6px; font-weight: 500; }
.dtu-providerSub { color: var(--dsw-alias-label-secondary); font-weight: 400; font-size: 11.5px; }
.dtu-modelCell { max-width: 240px; overflow: hidden; text-overflow: ellipsis; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 12px; }
.dtu-empty { padding: 32px 16px; color: var(--dsw-alias-label-secondary); font-size: 13px; text-align: center; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 12px; }
.dtu-notice { margin-bottom: 14px; padding: 10px 14px; border: 1px solid var(--dsw-alias-state-warn-primary); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 12.5px; }
.dtu-error { padding: 16px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
.dtu-errorTitle { color: var(--dsw-alias-state-error-primary); font-size: 14px; font-weight: 600; }
.dtu-errorBody { margin: 6px 0 12px; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.dtu-loading { display: flex; align-items: center; justify-content: center; gap: 10px; padding: 48px 16px; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.dtu-spinner { width: 16px; height: 16px; flex: none; border: 2px solid var(--dsw-alias-border-l2); border-top-color: var(--dsw-alias-brand-primary); border-radius: 50%; animation: dtu-spin .8s linear infinite; }
@keyframes dtu-spin { to { transform: rotate(360deg); } }
.dtu-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; margin-top: 20px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 18px; }
`

    function formatCompact(n) {
      const num = Number(n) || 0
      if (num <= 0) return '0'
      if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '')}B`
      if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(num >= 100_000_000 ? 1 : 2).replace(/\.?0+$/, '')}M`
      if (num >= 10_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`
      if (num >= 1_000) return `${(num / 1_000).toFixed(2).replace(/\.?0+$/, '')}K`
      return String(Math.round(num))
    }

    function formatExact(n, locale) {
      try { return new Intl.NumberFormat(locale).format(Math.round(Number(n) || 0)) }
      catch { return String(Math.round(Number(n) || 0)) }
    }

    function formatPercent(ratio) {
      const num = Number(ratio) || 0
      if (num <= 0) return '0%'
      const pct = Math.min(100, num * 100)
      return `${pct >= 10 ? pct.toFixed(1) : pct.toFixed(2).replace(/\.?0+$/, '')}%`
    }

    function interpolate(template, params) {
      let out = String(template || '')
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          out = out.replaceAll(`{${k}}`, String(v))
        }
      }
      return out
    }

    function currentLocalMonth() {
      const d = new Date()
      const m = d.getMonth() + 1
      return `${d.getFullYear()}-${m < 10 ? '0' + m : m}`
    }

    function shiftMonth(monthKey, delta) {
      const [y, m] = monthKey.split('-').map(Number)
      const dt = new Date(y, (m - 1) + delta, 1)
      const mm = dt.getMonth() + 1
      return `${dt.getFullYear()}-${mm < 10 ? '0' + mm : mm}`
    }

    function UsageIcon() {
      return h('svg', {
        width: 16,
        height: 16,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': true,
        focusable: false,
      },
        h('rect', { x: 4, y: 13, width: 3.6, height: 7, rx: 1.2, fill: 'currentColor', opacity: 0.72 }),
        h('rect', { x: 10.2, y: 8.5, width: 3.6, height: 11.5, rx: 1.2, fill: 'currentColor', opacity: 0.88 }),
        h('rect', { x: 16.4, y: 4, width: 3.6, height: 16, rx: 1.2, fill: 'currentColor' }),
      )
    }

    function UsagePage({ fetchSummary, onReset, embedded, showInSidebarStore, t }) {
      const [scope, setScope] = useState('all')
      const [category, setCategory] = useState('all')
      const [range, setRange] = useState('30d')
      const [month, setMonth] = useState(currentLocalMonth)
      const [source, setSource] = useState('all')
      const [chartMode, setChartMode] = useState('type')
      const [hoveredDate, setHoveredDate] = useState(null)
      const [data, setData] = useState(null)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState(null)
      const [showInSidebar, setShowInSidebar] = useState(() => showInSidebarStore.get())
      const [reloadTick, setReloadTick] = useState(0)
      const reqSeq = useRef(0)

      useEffect(() => showInSidebarStore.subscribe(() => setShowInSidebar(showInSidebarStore.get())), [showInSidebarStore])

      const load = useCallback(async () => {
        const seq = ++reqSeq.current
        setLoading(true)
        setError(null)
        const payload = {
          scope,
          category,
          range,
          ...(range === 'month' ? { month } : {}),
          ...(source !== 'all' ? { source } : {}),
          tzOffsetMinutes: new Date().getTimezoneOffset(),
        }
        const res = await fetchSummary(payload)
        if (seq !== reqSeq.current) return
        if (res && res.ok && res.value) {
          setData(res.value)
          setHoveredDate(null)
        } else {
          setError(res?.error?.message || 'Unknown error')
        }
        setLoading(false)
      }, [fetchSummary, scope, category, range, month, source])

      useEffect(() => { void load() }, [load, reloadTick])
      useEffect(() => (onReset ? onReset(() => setReloadTick(n => n + 1)) : undefined), [onReset])

      const locale = t('locale')
      const maxMonth = currentLocalMonth()
      const canNextMonth = month < maxMonth

      const sourceLabel = useCallback((id, fallback) => {
        if (id === 'dsh-native') return t('dshNativeLabel')
        return fallback || id
      }, [t])

      const maxDaily = useMemo(() => {
        if (!data?.daily?.length) return 0
        return data.daily.reduce((m, r) => Math.max(m, r.totalTokens || 0), 0)
      }, [data])

      const activeDay = useMemo(() => {
        if (!data?.daily?.length) return null
        if (hoveredDate) return data.daily.find(d => d.date === hoveredDate) || null
        return [...data.daily].reverse().find(d => d.totalTokens > 0) || data.daily[data.daily.length - 1] || null
      }, [data, hoveredDate])

      const totals = data?.totals
      const mixTotal = totals ? Math.max(1, totals.totalTokens) : 1
      const nativeTotal = data?.byCategory?.find(c => c.category === 'native')?.totalTokens ?? 0
      const acpTotal = data?.byCategory?.find(c => c.category === 'acp')?.totalTokens ?? 0
      const labelStride = data?.daily?.length
        ? (data.daily.length <= 10 ? 1 : data.daily.length <= 20 ? 2 : data.daily.length <= 35 ? 5 : Math.ceil(data.daily.length / 8))
        : 1

      const bodyChildren = []

      // Header
      bodyChildren.push(h('header', { key: 'head', className: 'dtu-head' },
        h('div', null,
          h('h2', { className: 'dtu-title' }, t('title')),
          h('p', { className: 'dtu-subtitle' }, t('subtitle')),
        ),
        h('button', {
          type: 'button',
          className: 'dtu-btn',
          disabled: loading,
          onClick: () => setReloadTick(n => n + 1),
        }, loading ? t('refreshing') : t('refresh')),
      ))

      // Sidebar shortcut preference card
      bodyChildren.push(h('div', { key: 'pref', className: 'dtu-prefCard' },
        h('div', { className: 'dtu-prefText' },
          h('div', { className: 'dtu-prefTitle' }, t('sidebarToggleTitle')),
          h('div', { className: 'dtu-prefDesc' }, t('sidebarToggleDesc')),
        ),
        h('button', {
          type: 'button',
          role: 'switch',
          className: 'dtu-switch',
          'aria-checked': String(showInSidebar),
          'aria-label': t('sidebarToggleTitle'),
          onClick: () => showInSidebarStore.set(!showInSidebar),
        }, h('span', { className: 'dtu-switchThumb' })),
      ))

      // Toolbar: scope + category + time range + month picker
      bodyChildren.push(h('div', { key: 'toolbar', className: 'dtu-toolbar' },
        h('div', { className: 'dtu-segGroup', role: 'group' },
          h('button', { type: 'button', className: 'dtu-segBtn', 'aria-pressed': String(scope === 'all'), onClick: () => setScope('all') }, t('scopeAll')),
          h('button', { type: 'button', className: 'dtu-segBtn', 'aria-pressed': String(scope === 'dsh'), onClick: () => setScope('dsh') }, t('scopeDsh')),
        ),
        h('div', { className: 'dtu-segGroup', role: 'group' },
          [['all', 'catAll'], ['native', 'catNative'], ['acp', 'catAcp']].map(([id, key]) =>
            h('button', {
              key: id,
              type: 'button',
              className: 'dtu-segBtn',
              'aria-pressed': String(category === id),
              onClick: () => { setCategory(id); setSource('all') },
            }, t(key)),
          ),
        ),
        h('div', { className: 'dtu-segGroup', role: 'group' },
          [['today', 'rangeToday'], ['7d', 'range7d'], ['30d', 'range30d'], ['month', 'rangeMonth'], ['all', 'rangeAll']].map(([id, key]) =>
            h('button', {
              key: id,
              type: 'button',
              className: 'dtu-segBtn',
              'aria-pressed': String(range === id),
              onClick: () => setRange(id),
            }, t(key)),
          ),
        ),
        range === 'month' && h('div', { className: 'dtu-monthNav' },
          h('button', { type: 'button', className: 'dtu-btn dtu-monthBtn', 'aria-label': t('prevMonth'), onClick: () => setMonth(m => shiftMonth(m, -1)) }, '‹'),
          h('select', {
            className: 'dtu-select',
            value: month,
            'aria-label': t('rangeMonth'),
            onChange: e => setMonth(e.target.value),
          }, [...new Set([month, ...(data?.availableMonths || [maxMonth])])].sort((a, b) => b.localeCompare(a)).map(m =>
            h('option', { key: m, value: m }, m),
          )),
          h('button', { type: 'button', className: 'dtu-btn dtu-monthBtn', 'aria-label': t('nextMonth'), disabled: !canNextMonth, onClick: () => setMonth(m => shiftMonth(m, 1)) }, '›'),
        ),
      ))

      // Tool/source filter pills
      if (data?.availableSources?.length) {
        const visibleSources = data.availableSources.filter(item => category === 'all' || item.category === category)
        if (visibleSources.length > 0) {
          bodyChildren.push(h('div', { key: 'pills', className: 'dtu-pills', role: 'group' },
            h('button', {
              type: 'button',
              className: 'dtu-pill',
              'aria-pressed': String(source === 'all'),
              onClick: () => setSource('all'),
            }, t('allSources')),
            visibleSources.map(item => h('button', {
              key: item.id,
              type: 'button',
              className: 'dtu-pill',
              'aria-pressed': String(source === item.id),
              onClick: () => setSource(prev => prev === item.id ? 'all' : item.id),
            },
              h('span', { className: 'dtu-dot', style: { background: colorForSource(item.id) } }),
              h('span', null, sourceLabel(item.id, item.label)),
            )),
          ))
        }
      }

      if (error && data) {
        bodyChildren.push(h('div', { key: 'notice', className: 'dtu-notice', role: 'status' }, `${t('errorNotice')} (${error})`))
      }

      if (loading && !data) {
        bodyChildren.push(h('div', { key: 'loading', className: 'dtu-loading' },
          h('span', { className: 'dtu-spinner', 'aria-hidden': true }),
          h('span', null, t('loading')),
        ))
      } else if (error && !data) {
        bodyChildren.push(h('div', { key: 'error', className: 'dtu-error', role: 'alert' },
          h('div', { className: 'dtu-errorTitle' }, t('errorTitle')),
          h('div', { className: 'dtu-errorBody' }, error),
          h('button', { type: 'button', className: 'dtu-btn', onClick: () => setReloadTick(n => n + 1) }, t('retry')),
        ))
      } else if (data && totals) {
        // KPI cards
        bodyChildren.push(h('section', { key: 'kpis', className: 'dtu-cards' },
          h('div', { className: 'dtu-card' },
            h('div', { className: 'dtu-cardLabel' }, t('kpiTotal')),
            h('div', { className: 'dtu-cardValue', title: formatExact(totals.totalTokens, locale) }, formatCompact(totals.totalTokens)),
            h('div', { className: 'dtu-cardHint' },
              category === 'all' && source === 'all'
                ? interpolate(t('nativeVsAcp'), { native: formatCompact(nativeTotal), acp: formatCompact(acpTotal) })
                : formatExact(totals.totalTokens, locale),
            ),
          ),
          h('div', { className: 'dtu-card' },
            h('div', { className: 'dtu-cardLabel' }, t('kpiCacheRate')),
            h('div', { className: 'dtu-cardValue dtu-cardAccent' }, formatPercent(totals.cacheHitRate)),
            h('div', { className: 'dtu-cardHint' }, interpolate(t('cacheReadWrite'), { read: formatCompact(totals.cacheReadTokens), write: formatCompact(totals.cacheWriteTokens) })),
          ),
          h('div', { className: 'dtu-card' },
            h('div', { className: 'dtu-cardLabel' }, t('kpiMix')),
            h('div', { className: 'dtu-cardValue' }, formatCompact(totals.inputTokens + totals.outputTokens)),
            h('div', { className: 'dtu-cardHint' }, interpolate(t('inOutInline'), { input: formatCompact(totals.inputTokens), output: formatCompact(totals.outputTokens) })),
            totals.totalTokens > 0 && h('div', { className: 'dtu-mixBar', 'aria-hidden': true },
              h('span', { style: { width: `${(totals.inputTokens / mixTotal) * 100}%`, background: TYPE_COLORS.input } }),
              h('span', { style: { width: `${(totals.cacheReadTokens / mixTotal) * 100}%`, background: TYPE_COLORS.cacheRead } }),
              h('span', { style: { width: `${(totals.cacheWriteTokens / mixTotal) * 100}%`, background: TYPE_COLORS.cacheWrite } }),
              h('span', { style: { width: `${(totals.outputTokens / mixTotal) * 100}%`, background: TYPE_COLORS.output } }),
            ),
          ),
          h('div', { className: 'dtu-card' },
            h('div', { className: 'dtu-cardLabel' }, t('kpiActivity')),
            h('div', { className: 'dtu-cardValue' }, formatExact(totals.requests, locale)),
            h('div', { className: 'dtu-cardHint' }, interpolate(t('sessionsCount'), { count: totals.sessions })),
          ),
        ))

        if (totals.totalTokens === 0) {
          bodyChildren.push(h('div', { key: 'empty', className: 'dtu-empty' }, t('empty')))
        } else {
          // By source distribution
          if (source === 'all' && data.bySource?.length > 0) {
            bodyChildren.push(h('section', { key: 'bySource', className: 'dtu-section' },
              h('div', { className: 'dtu-sectionHead' },
                h('div', null,
                  h('h3', { className: 'dtu-sectionTitle' }, t('sourceTitle')),
                  h('p', { className: 'dtu-sectionHint' }, t('sourceHint')),
                ),
              ),
              h('div', { className: 'dtu-sourceList' },
                data.bySource.map(row => {
                  const share = totals.totalTokens > 0 ? (row.totalTokens / totals.totalTokens) * 100 : 0
                  const color = colorForSource(row.source)
                  return h('button', {
                    key: row.source,
                    type: 'button',
                    className: 'dtu-sourceRow',
                    onClick: () => setSource(row.source),
                  },
                    h('div', { className: 'dtu-sourceTop' },
                      h('span', { className: 'dtu-sourceName' },
                        h('span', { className: 'dtu-dot', style: { background: color } }),
                        h('span', null, sourceLabel(row.source, row.label)),
                        h('span', { className: 'dtu-tag' }, row.category === 'native' ? t('nativeTag') : t('acpTag')),
                        h('span', { className: 'dtu-tag' }, `${share.toFixed(1)}%`),
                      ),
                      h('span', { className: 'dtu-sourceTotal', title: formatExact(row.totalTokens, locale) }, formatCompact(row.totalTokens)),
                    ),
                    h('div', { className: 'dtu-progress' },
                      h('span', { style: { width: `${Math.max(2, share)}%`, background: color } }),
                    ),
                    h('div', { className: 'dtu-sourceMeta' },
                      h('span', null, `${t('inputLabel')} ${formatCompact(row.inputTokens)}`),
                      h('span', null, `${t('cacheReadLabel')} ${formatCompact(row.cacheReadTokens)} (${formatPercent(row.cacheHitRate)})`),
                      row.cacheWriteTokens > 0 && h('span', null, `${t('cacheWriteLabel')} ${formatCompact(row.cacheWriteTokens)}`),
                      h('span', null, `${t('outputLabel')} ${formatCompact(row.outputTokens)}`),
                      h('span', null, interpolate(t('requestsCount'), { count: formatExact(row.requests, locale) })),
                      h('span', null, interpolate(t('sessionsCount'), { count: row.sessions })),
                      h('span', null, interpolate(t('modelsCount'), { count: row.modelsCount })),
                    ),
                  )
                }),
              ),
            ))
          }

          // Daily stacked chart
          if (data.daily?.length > 0) {
            bodyChildren.push(h('section', { key: 'daily', className: 'dtu-section' },
              h('div', { className: 'dtu-sectionHead' },
                h('h3', { className: 'dtu-sectionTitle' }, t('dailyTitle')),
                h('div', { className: 'dtu-segGroup', role: 'group' },
                  h('button', { type: 'button', className: 'dtu-segBtn', 'aria-pressed': String(chartMode === 'type'), onClick: () => setChartMode('type') }, t('chartByType')),
                  h('button', { type: 'button', className: 'dtu-segBtn', 'aria-pressed': String(chartMode === 'source'), onClick: () => setChartMode('source') }, t('chartBySource')),
                ),
              ),
              h('div', { className: 'dtu-legend' },
                chartMode === 'type'
                  ? [
                    ['input', TYPE_COLORS.input, t('inputLabel')],
                    ['cacheRead', TYPE_COLORS.cacheRead, t('cacheReadLabel')],
                    ['cacheWrite', TYPE_COLORS.cacheWrite, t('cacheWriteLabel')],
                    ['output', TYPE_COLORS.output, t('outputLabel')],
                  ].map(([k, color, label]) =>
                    h('span', { key: k, className: 'dtu-legendItem' },
                      h('span', { className: 'dtu-dot', style: { background: color } }),
                      label,
                    ),
                  )
                  : (data.bySource || []).map(row =>
                    h('span', { key: row.source, className: 'dtu-legendItem' },
                      h('span', { className: 'dtu-dot', style: { background: colorForSource(row.source) } }),
                      sourceLabel(row.source, row.label),
                    ),
                  ),
              ),
              activeDay && h('div', { className: 'dtu-readout' },
                interpolate(t('dayReadout'), {
                  date: activeDay.date,
                  total: formatCompact(activeDay.totalTokens),
                  input: formatCompact(activeDay.inputTokens),
                  cacheRead: formatCompact(activeDay.cacheReadTokens),
                  cacheWrite: formatCompact(activeDay.cacheWriteTokens),
                  output: formatCompact(activeDay.outputTokens),
                  requests: formatExact(activeDay.requests, locale),
                }),
              ),
              h('div', { className: 'dtu-chart', role: 'list', 'aria-label': t('dailyTitle') },
                data.daily.map((day, idx) => {
                  const heightPct = maxDaily > 0 && day.totalTokens > 0 ? Math.max(4, (day.totalTokens / maxDaily) * 100) : 0
                  const isSelected = activeDay?.date === day.date
                  const showLabel = idx === 0 || idx === data.daily.length - 1 || idx % labelStride === 0
                  const segments = chartMode === 'type'
                    ? [
                      { key: 'output', value: day.outputTokens, color: TYPE_COLORS.output },
                      { key: 'cacheWrite', value: day.cacheWriteTokens, color: TYPE_COLORS.cacheWrite },
                      { key: 'cacheRead', value: day.cacheReadTokens, color: TYPE_COLORS.cacheRead },
                      { key: 'input', value: day.inputTokens, color: TYPE_COLORS.input },
                    ].filter(seg => seg.value > 0)
                    : Object.entries(day.bySource || {})
                      .filter(([, val]) => val > 0)
                      .sort((a, b) => b[1] - a[1])
                      .map(([srcId, val]) => ({ key: srcId, value: val, color: colorForSource(srcId) }))
                  return h('button', {
                    key: day.date,
                    type: 'button',
                    role: 'listitem',
                    className: `dtu-barCol${isSelected ? ' is-selected' : ''}`,
                    title: `${day.date}: ${formatExact(day.totalTokens, locale)} tokens (${day.requests})`,
                    onMouseEnter: () => setHoveredDate(day.date),
                    onFocus: () => setHoveredDate(day.date),
                    onClick: () => setHoveredDate(day.date),
                  },
                    h('span', { className: 'dtu-barTrack' },
                      heightPct > 0 && h('span', { className: 'dtu-barStack', style: { height: `${heightPct}%` } },
                        segments.map(seg => h('span', { key: seg.key, className: 'dtu-barSeg', style: { flexGrow: seg.value, background: seg.color } })),
                      ),
                    ),
                    h('span', { className: 'dtu-barLabel' }, showLabel ? day.date.slice(5) : ''),
                  )
                }),
              ),
            ))
          }

          // Per-model table
          if (data.byModel?.length > 0) {
            bodyChildren.push(h('section', { key: 'models', className: 'dtu-section' },
              h('div', { className: 'dtu-sectionHead' },
                h('h3', { className: 'dtu-sectionTitle' }, t('modelsTitle')),
              ),
              h('div', { className: 'dtu-tableWrap' },
                h('table', { className: 'dtu-table' },
                  h('thead', null,
                    h('tr', null,
                      h('th', null, t('colSource')),
                      h('th', null, t('colModel')),
                      h('th', { className: 'dtu-num' }, t('colRequests')),
                      h('th', { className: 'dtu-num' }, t('colTotal')),
                      h('th', { className: 'dtu-num' }, t('colInput')),
                      h('th', { className: 'dtu-num' }, t('colCacheRead')),
                      h('th', { className: 'dtu-num' }, t('colCacheWrite')),
                      h('th', { className: 'dtu-num' }, t('colOutput')),
                      h('th', { className: 'dtu-num' }, t('colHitRate')),
                    ),
                  ),
                  h('tbody', null,
                    data.byModel.map(row => h('tr', { key: `${row.source}\0${row.provider}\0${row.model}` },
                      h('td', null,
                        h('span', { className: 'dtu-sourceCell' },
                          h('span', { className: 'dtu-dot', style: { background: colorForSource(row.source) } }),
                          h('span', null, sourceLabel(row.source, row.sourceLabel)),
                          row.source === 'dsh-native' && row.provider && h('span', { className: 'dtu-providerSub' }, `(${row.provider})`),
                        ),
                      ),
                      h('td', { className: 'dtu-modelCell', title: row.model }, row.model),
                      h('td', { className: 'dtu-num' }, formatExact(row.requests, locale)),
                      h('td', { className: 'dtu-num dtu-strong', title: formatExact(row.totalTokens, locale) }, formatCompact(row.totalTokens)),
                      h('td', { className: 'dtu-num', title: formatExact(row.inputTokens, locale) }, formatCompact(row.inputTokens)),
                      h('td', { className: 'dtu-num', title: formatExact(row.cacheReadTokens, locale) }, formatCompact(row.cacheReadTokens)),
                      h('td', { className: 'dtu-num', title: formatExact(row.cacheWriteTokens, locale) }, formatCompact(row.cacheWriteTokens)),
                      h('td', { className: 'dtu-num', title: formatExact(row.outputTokens, locale) }, formatCompact(row.outputTokens)),
                      h('td', { className: 'dtu-num' }, formatPercent(row.cacheHitRate)),
                    )),
                  ),
                ),
              ),
            ))
          }
        }

        bodyChildren.push(h('footer', { key: 'foot', className: 'dtu-footer' },
          h('span', null, t('footnote')),
          h('span', null, `${t('updatedAt')} ${new Date(data.generatedAt).toLocaleTimeString(locale)}`),
        ))
      }

      return h('div', { className: `dtu-page${embedded ? ' dtu-embedded' : ''}` },
        h('div', { className: 'dtu-content' }, bodyChildren),
      )
    }

    return {
      inject: ['slots', 'locale', 'connection'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-token-usage: locale')
        const t = ctx.locale.bind(NS)
        ctx.effect(() => {
          const style = document.createElement('style')
          style.setAttribute('data-plugin', 'dsh-token-usage')
          style.textContent = styles
          document.head.append(style)
          return () => style.remove()
        }, 'dsh-token-usage: styles')

        const fetchSummary = async (query, signal) => {
          try {
            return await ctx.connection.rpc.call(CHANNEL, 'summary', query, signal)
          } catch {
            return {
              ok: false,
              error: { code: `${ERROR_PREFIX}transport`, message: 'The token usage request could not be sent.', details: { kind: 'network' } },
            }
          }
        }

        const onReset = (listener) => ctx.on('connection/reset', listener)

        let showInSidebar = readShowInSidebar()
        const sidebarListeners = new Set()
        const showInSidebarStore = {
          get: () => showInSidebar,
          set: (next) => {
            const flag = Boolean(next)
            if (flag === showInSidebar) return
            showInSidebar = flag
            writeShowInSidebar(flag)
            for (const listener of sidebarListeners) listener()
          },
          subscribe: (listener) => {
            sidebarListeners.add(listener)
            return () => sidebarListeners.delete(listener)
          },
        }

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: PANEL_ID,
          order: 16,
          label: () => t('panel'),
          locale: NS,
          inject: () => ({ fetchSummary, onReset, embedded: true, showInSidebarStore }),
        }, UsagePage))

        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: PANEL_ID,
        }, UsageIcon))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ fetchSummary, onReset, embedded: false, showInSidebarStore }),
        }, UsagePage))

        ctx.slots.inject('sidebar.panellist', () => {
          let unregister = null
          const sync = () => {
            if (showInSidebar) {
              unregister ??= ctx.slots.register({
                name: 'sidebar.panellist',
                id: PANEL_ID,
                order: 21,
                label: () => t('panel'),
              }, UsageIcon)
            } else if (unregister) {
              unregister()
              unregister = null
            }
          }
          const stop = showInSidebarStore.subscribe(sync)
          sync()
          return () => {
            stop()
            if (unregister) {
              unregister()
              unregister = null
            }
          }
        })
      },
    }
  },
})
