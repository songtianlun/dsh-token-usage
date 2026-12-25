# DSH 全栈 Token 用量统计插件（`@songtianlun/dsh-token-usage`）

在 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) 中统一统计和可视化 **DSH 原生模型**（DeepSeek、Gemini、OpenAI 等）以及各类 **外部 ACP / CLI Harness**（Antigravity / `agy`、Claude Code、Codex、Pi、OpenCode、WorkBuddy、Devin 及自定义 Harness）的 Token 消耗、缓存命中率、按模型明细与每日趋势，并提供只读智能体工具 `token_usage` 供对话内直接查询。

- **零外部依赖，无需构建**：纯标准 Node.js + 浏览器 ESM/IIFE，即装即用，支持中 / 英文自动切换并原生适配 DSH 深浅主题变量。
- **默认不打扰侧边栏**：默认仅集成在 **设置 → Token 用量**；页面顶部提供 **「在左侧边栏显示入口」** 开关（默认关闭），开启后可在左侧导航栏一键打开独立宽屏视图。
- **双口径智能去重**：支持一键切换 **「全部来源（DSH + 本机独立 CLI）」** 与 **「仅 DSH 会话」**，自动按会话 ID 去重，绝不重复计算。

---

## 支持的数据源

| 类别 | 工具 / 来源 | 数据来源路径与解析方式 |
| --- | --- | --- |
| **DSH 原生** | DeepSeek / Gemini / OpenAI 等 | `~/.dsh/sessions/**/session*.jsonl.zstd`（Node 原生 Zstandard 解压，按事件 `provider` / `model` 精准区分） |
| **外部 ACP / CLI** | **Antigravity (`agy`)** | `~/.gemini/antigravity-cli/brain/*/.system_generated/logs/transcript.jsonl`（含 `CHECKPOINT` 模型回填） |
| **外部 ACP / CLI** | **Claude Code** | `~/.claude/projects/**/*.jsonl`（及 `CLAUDE_CONFIG_DIR`，按 `message.id` / `requestId` 流式去重，过滤 `<synthetic>`） |
| **外部 ACP / CLI** | **Codex** | `~/.codex/sessions/**/*.jsonl` 与 `archived_sessions/**/*.jsonl`（及 `CODEX_HOME`，按 `total_token_usage` 增量去重） |
| **其他外部 ACP** | **Pi / OpenCode / WorkBuddy / Devin / 自定义 Harness** | 读取 `~/.dsh/sessions/` 中的外部 Harness 用量事件及 `~/.dsh/harness-plugin/*.json.reports` 兜底 |

> 可通过环境变量覆盖默认路径：`DSH_DATA_DIR`、`AGY_APP_DATA_DIR`、`CLAUDE_CONFIG_DIR`、`CODEX_HOME`。

---

## 核心功能

- **多维筛选**：
  - 来源口径：`全部来源` / `仅 DSH 会话`
  - 类别筛选：`全部类型` / `仅 DSH 原生` / `仅外部 ACP`
  - 时间范围（本地时区）：`今日` / `近 7 天` / `近 30 天` / `按月翻页` / `全部`
  - 按工具/来源胶囊一键下钻
- **核心指标总览**：总 Tokens（含原生 vs 外部 ACP 占比）、缓存命中率（读取/写入）、非缓存输入与输出构成（4 色堆叠比例条）、请求数与会话数。
- **按工具分布与下钻**：按总消耗降序展示每个工具的占比条与细分明细，点击任意一行立即聚焦该工具。
- **每日堆叠趋势柱状图**：支持切换 **按 Token 类型（非缓存输入 / 缓存读取 / 缓存写入 / 输出）** 与 **按工具来源** 堆叠视图，悬停或点击柱子展示精确读数。
- **按模型明细表**：逐模型列出工具/底层提供商、请求数、总 Tokens、非缓存输入、缓存读取、缓存写入、输出与缓存命中率。
- **只读智能体工具 `token_usage`**：在对话中直接问「统计一下我最近 7 天 agy、Claude Code 和 DSH 原生模型各用了多少 token」，智能体可直接调用该工具返回结构化结果。
- **安全边界**：RPC 通道 `/dsh-token-usage` 仅允许 `owner` 主体访问；日志读取完全在宿主机本地完成，不外传任何会话正文或凭据。

---

## 安装方式

### 方式一：从 npmjs 安装（推荐）

```bash
dsh plugin --profile web add @songtianlun/dsh-token-usage
```

### 方式二：直接从 GitHub 安装

```bash
dsh plugin --profile web add github:songtianlun/dsh-token-usage
```

### 方式三：本地打包安装

```bash
git clone git@github.com:songtianlun/dsh-token-usage.git
cd dsh-token-usage
npm pack
dsh plugin --profile web add "$(pwd)/songtianlun-dsh-token-usage-1.0.0.tgz"
```

---

## 发布到 npmjs

仓库已内置 [`.github/workflows/publish.yml`](.github/workflows/publish.yml)，发布前会自动执行 `npm test` 与清单校验：

1. **方式 A（npm Trusted Publishing，推荐无密钥）**：在 npmjs.org 为 `@songtianlun/dsh-token-usage` 绑定 GitHub 仓库 `songtianlun/dsh-token-usage` 与工作流 `publish.yml`。
2. **方式 B（`NPM_TOKEN` Secret）**：在 GitHub 仓库 `Settings → Secrets and variables → Actions` 中添加具备发布权限的 `NPM_TOKEN`。
3. **触发发布**：
   - 在 GitHub 仓库 **Actions → Publish to npm → Run workflow** 手动触发（支持先勾选 `dry_run` 预检）；或
   - 推送与 `package.json` 版本一致的标签，例如：`git tag v1.0.0 && git push origin v1.0.0`。

安装完成后重启 DSH 服务并刷新浏览器，打开左下角 **设置 → Token 用量** 即可查看。

---

## 运行测试

```bash
npm test
```

---

## License

[MIT](LICENSE)
