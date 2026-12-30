# dsh-web-search

[![CI](https://github.com/Luca4Don3/dsh-web-search/actions/workflows/ci.yml/badge.svg)](https://github.com/Luca4Don3/dsh-web-search/actions/workflows/ci.yml) [![version](https://img.shields.io/badge/version-0.11.34-blue)](https://github.com/Luca4Don3/dsh-web-search/releases) [![license](https://img.shields.io/badge/license-MITNC-green)](https://github.com/Luca4Don3/dsh-web-search/blob/main/LICENSE) [![node](https://img.shields.io/badge/node-%E2%89%A524-brightgreen)](https://github.com/Luca4Don3/dsh-web-search/blob/main/package.json) [![topic](https://img.shields.io/badge/topic-dsh--plugin-blueviolet)](https://github.com/topics/dsh-plugin)

> 本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。
>
> 本仓库**没有发布 npm 包**；npm 上同名的 `dsh-web-search` 属于另一个独立项目，安装请认准 `github:Luca4Don3/dsh-web-search`。

同时兼容 **DSH** 与 **Pi** 的网页搜索 / 网页抓取插件，一个仓库、一份内核、两套宿主适配。

| 能力 | DSH | Pi |
| --- | --- | --- |
| 搜索 | 向 `ctx.web` 注册提供方 `free-first` | 注册模型工具 `web_search` |
| 抓取 | 向 `ctx.web` 注册提供方 `local-first` | 注册模型工具 `web_fetch` |
| 密钥菜单 | —（配置来自 Cordis 配置） | `/web-search-auth` 命令 |

匿名顺序为 **Exa → Parallel → Tavily → Firecrawl → TinyFish（keyless）→ SearXNG（自建，配置后启用）**；计费顺序为 **Exa → Tavily → Parallel → Firecrawl → SerpApi**。默认禁止计费，只有显式授权且在匿名通道全部失败后才会尝试密钥通道。TinyFish 只有零凭据匿名通道。

## 结构

```text
src/
├── search/     # 搜索内核：路由、协议、MCP 解析、脱敏、正文落盘
├── quota/      # 额度预检、冷却状态、私有持久化
├── auth/       # 凭据解析与系统密钥库（macOS Keychain / Linux secret-tool）
├── fetch/      # 抓取内核：SSRF 校验、有界响应、HTML→Markdown
├── shared/     # 两个内核共用的有界响应体读取
└── hosts/
    ├── dsh.ts      # Cordis 插件：注册搜索与抓取提供方
    ├── pi.ts       # Pi：web_search 工具 + /web-search-auth
    └── pi-fetch.ts # Pi：web_fetch 工具
```

内核不 import 任何宿主 API，因此两个宿主共用同一套路由、额度、冷却与脱敏行为，也可以离线测试。

## 安装

### 从插件市场或 GitHub 源码安装（推荐）

```bash
dsh plugin --profile web add github:Luca4Don3/dsh-web-search
```

安装器会拉取本仓库 `main`，由 pnpm 装好运行依赖，并启用 `free-first`（搜索）与 `local-first`（抓取）两个提供方。本仓库没有发布 npm 包，不要执行 `dsh plugin --profile web add dsh-web-search`——npm 上的 `dsh-web-search` 是另一个项目。

### 从本地检出目录安装

从本地检出目录安装到 DSH 或 Pi 前，先用 Node.js 24 或更新版本准备运行依赖。

```bash
cd /absolute/path/to/dsh-web-search
npm ci --omit=dev --omit=peer --ignore-scripts --no-audit --no-fund
```

检出目录已包含 DSH 的编译产物和 Pi 的 TypeScript 入口。上述命令会把 `@deepseek-ai/schemastery`、`undici` 及其依赖装进该目录，宿主各自提供运行时接口。

### DSH

将 `my-profile` 换成目标 DSH profile 名称，在上一步的目录中执行。

```bash
dsh plugin --profile my-profile add "link:$PWD"
```

`cordis.patch.yml` 会同时启用 `free-first`（搜索）与 `local-first`（抓取）。抓取提供方使用独立 id，因为官方插件已占用 `http`；若你已有自定义 `fetchProvider`，请保留你的选择。

安装、更新或重新启用之后通常需要重启 DSH；如果 profile 启用了 HMR，下文「GitHub 热更新」会把更新交给 DSH 插件管理器热重载，宿主侧无需重启，客户端界面变化可能仍需刷新页面。报错与处理见「排障」。

### GitHub 热更新

在 `0.3.0-rc.4`、`0.3.0-rc.5`、`0.4.0-alpha.1`、`0.4.0-alpha.2`、`0.4.0-alpha.3`、`0.4.0-rc.1`、`0.4.0-rc.2` 与 `0.4.1-alpha.1` 上，profile 启用 HMR 时，打开 dsh-web-search 的插件详情页，顶部操作栏（`plugins.detail.actions`）与标题旁（`plugins.detail.badge`）提供对齐 DSH 原生 npm 更新样式的 GitHub 更新入口：

- 只读检查公开仓库 `Luca4Don3/dsh-web-search` 的 `main` 最新 commit 与该 commit 的 `package.json`（带同源校验与 5 分钟缓存，手动点击「检查更新」时通过 `?force=1` 绕过缓存）；
- 有新版本时在标题旁展示「可更新」标签，顶部操作栏展示主按钮「升级到 {version}」与「检查更新」按钮（两个插槽共享同一份检查状态，避免重复请求）；
- 点击「升级到 {version}」弹出原生 `Modal` 对话框展示版本对比、仓库与 commit 链接、提交时间及最新提交摘要，确认后调用 DSH 插件管理器的 `updateBundle`；更新期间在页面挂出独立于 HMR 的进度浮层（避免 DSH 0.4 先卸载旧版再安装新版时窗口消失），新版挂载后自动经 `pluginNavigation` 切回本插件详情页，若安装与自动回滚均失败则在浮层中提供一键重装；按 `result.application` 区分热重载成功、`restart-required` 警告与失败诊断，并在缺少 `Modal`/`Tag`/`StateDot` 原语或 `remote.pluginManager` 的旧宿主上安全降级；
- 若磁盘上已装到 main 的版本、而运行中的宿主尚未重启（版本比较没有可装的更新），卡片会展示「已安装 x，重启 DSH 后生效」而不是给出会失败的升级按钮；
- 检查不读取任何凭据；首次安装包含此入口的版本仍需手动安装一次。

更新检查需要访问 `api.github.com`；未认证 API 有速率限制，插件会缓存检查结果。

顶层 `engines.dsh` 与 `@deepseek-ai/dsh-web` peer 逐版本枚举十八个宿主版本：RC 线 `0.2.2-rc.1`–`0.2.2-rc.5`、`0.2.3-alpha.4`、`0.3.0-alpha.1`、0.3.0 RC 线 `0.3.0-rc.1`／`0.3.0-rc.2`／`0.3.0-rc.3`／`0.3.0-rc.4`／`0.3.0-rc.5` 与 `0.4.0-alpha.1`／`0.4.0-alpha.2`／`0.4.0-alpha.3`／`0.4.0-rc.1`／`0.4.0-rc.2`／`0.4.1-alpha.1`（npm `latest` 与 `next` 均为 `0.4.0-rc.2`、`alpha` 为 `0.4.1-alpha.1`）。DSH 安装器按该列表检查当前版本，未列出的版本会被拒绝安装；另给 0.3／0.4 线各加一条向前范围：`^0.3.0-rc.5` 放行 0.3.0 的后续预发布与正式版，`^0.4.0-alpha.2` 放行 0.4.0 的后续 RC、0.4.0 正式版与 0.4.x 正式版（宿主按 `semver.satisfies(…, { includePrerelease: true })` 判定，同线后续的预发布也参与匹配），后续 RC 不必每次等插件发版；范围内的版本仍由定时宿主矩阵（alpha／next 通道）持续验证，契约一旦变化会在矩阵中失败并进入适配。Cordis peer `^4.0.5 || 4.2.0-alpha.1 || 4.2.0-alpha.4 || 4.2.2-alpha.3 || 4.2.2-alpha.4 || 4.3.0 || 4.3.1-alpha.1 || ^4.2.2-alpha.4` 覆盖 RC 宿主的 `4.1.0`、alpha 宿主的 `4.2.0-alpha.1`／`4.2.0-alpha.4`，`0.3.0-rc.1` 起使用的稳定版 `4.2.0`（`0.3.0-rc.3` 起为 `4.2.1`），以及 `0.4.0-alpha.1` 的 `4.2.2-alpha.3`、`0.4.0-alpha.2`／`0.4.0-alpha.3` 的 `4.2.2-alpha.4`、`0.4.0-rc.1`／`0.4.0-rc.2` 的 `4.3.0` 与 `0.4.1-alpha.1` 的 `4.3.1-alpha.1`（在 4.3.0+ 上已接入 `Fiber.signal` 用于插件卸载／热重载时中止在途 GitHub 更新检查，且回调不改变 fiber 状态，兼容 4.3.1-alpha.1 的同步中止时机）。运行时通过宿主注册搜索和抓取提供方，缺少必要接口时报告 `WEB_SEARCH_UNSUPPORTED_HOST`。两个提供方都带可选的 `title` 与 `description`：宿主 `0.2.2-rc.5` 起的选择器会展示它们，更早的版本忽略这两个字段、退回显示 id；`description` 覆盖 DSH 界面支持的 8 种语言。开发锁文件固定 RC5 测试基线。

声明哪些版本，取决于**逐版本核对到的特性差异**，而不是版本号的远近；已核对过的精确版本逐条枚举，0.3／0.4 线的后续 RC 与正式版用 caret 范围放行。下表覆盖当前声明的全部宿主版本：RC 线五版共享同一份提供方契约，复验落在 `0.2.2-rc.5`；`0.2.3-alpha.4`、`0.3.0-alpha.1`、`0.3.0-rc.1`、`0.3.0-rc.2`、`0.3.0-rc.3`、`0.3.0-rc.4`、`0.3.0-rc.5`、`0.4.0-alpha.1`、`0.4.0-alpha.2`、`0.4.0-alpha.3`、`0.4.0-rc.1`、`0.4.0-rc.2` 与 `0.4.1-alpha.1` 各跑过一次完整的宿主契约矩阵。契约列记录当时跑完的用例数：2026-12-24 起矩阵从 10 条扩到 12 条（新增真实 `webServer` 路由契约与客户端 `inject` 键名检查），并对每个宿主额外跑一遍提供方类型契约；`12/12` 指该代次在新矩阵下的结果。

| 宿主版本 | 该版本带来的变化 | 对本插件的影响 | 契约 |
|---|---|---|---|
| `0.2.2-rc.1` | RC 线首版；提供方接口就是本插件实现的那一组 | 提供方契约基线 | 历史矩阵 |
| `0.2.2-rc.2` | RC 迭代版；未改动提供方接口 | 无需适配 | 历史矩阵 |
| `0.2.2-rc.3` | RC 迭代版；未改动提供方接口 | 无需适配 | 历史矩阵 |
| `0.2.2-rc.4` | RC 迭代版；未改动提供方接口 | 无需适配 | 历史矩阵 |
| `0.2.2-rc.5` | RC 线收尾版；就绪检查按模型步骤准入工具 | 提供方契约基线 | 10/10 |
| `0.2.3-alpha.4` | **就绪语义重做**：改为「按 Agent 提供工具」，在 `agent/created` 与 `model/selection`／`request/header` 时以 `searchReady(llmProvider)`／`fetchReady(llmProvider)` 询问，并新增 `readiness.ts` | 本插件不实现 `ready()`，宿主按「匿名提供方默认可接纳」处理；必须在该代次复验 | 10/10 |
| `0.3.0-alpha.1` | 宿主内部 `HarnessError` 从 `dsh-llm` 移到 `dsh-error`；`schemastery` 升到 3.20；cordis 升到 `4.2.0-alpha.4` | 提供方类型声明逐字相同 | 10/10 |
| `0.3.0-rc.1` | 0.3.0 的 RC 版；cordis 升到稳定版 `4.2.0` | 提供方类型声明与 alpha.1 逐字相同 | 10/10 |
| `0.3.0-rc.2` | `dsh-web`、`dsh-package-manifest`、`dsh-error` 一并升到 rc.2，客户端新增可选插槽 `plugins.item.control` | 提供方类型声明与 rc.1 **逐字相同**；`dsh-client-ui-primitives` 除版本号外无差异；新增插槽本插件不使用 | 10/10 |
| `0.3.0-rc.3` | `cordis` 升到 4.2.1、`schemastery` 升到 3.20.1；`dsh-api-remotes` 的 remote 契约只在 `agent-preset-registry` 与 `user-questions` 有变化；聊天预设收紧工具与工作目录提示，CUA 默认开启 | 提供方类型声明与 rc.2 **逐字相同**；`dsh-client-ui-primitives`、`dsh-client-locale`、`dsh-client-ui-settings`、`dsh-client-ui-slots` 除版本号外无差异；本插件使用的 credentials remote 契约未变 | 10/10 |
| `0.3.0-rc.4` | 各 `dsh-*` 包升到 rc.4，cordis 与 schemastery 版本不变；逐文件核对相关宿主与客户端包，除 package.json 外无差异（`dsh-client-modules` 只改内嵌构建 commit） | 提供方类型声明与 rc.3 **逐字相同**；本插件使用的 credentials、`slots`、locale、configForms 与 module loader 契约未变 | 12/12 + 类型契约 |
| `0.3.0-rc.5` | `dsh-web` 的 `WebError` 基类改从 `dsh-error` 导入（此前经 `dsh-llm`）；cordis 仍为 `4.2.1`、`schemastery` 仍为 `3.20.1`，各 `dsh-*` 包升到 rc.5 | 提供方类型声明与 rc.4 **逐字相同**；`dsh-client-ui-plugin-manager`、`dsh-api-remotes`、`dsh-client-ui-primitives`、`dsh-client-locale`、`dsh-client-ui-slots`、`dsh-package-manifest` 与 `dsh-host-webserver` 除 package.json 外无差异 | 12/12 + 类型契约 |
| `0.4.0-alpha.1` | `cordis` 升到 `4.2.2-alpha.3`、`schemastery` 升到 `3.20.2-alpha.3`；Cordis 关联服务键名改用 `:`（旧 `.` 由运行时归一化）；`ctx.on()`／`ctx.once()` 第三参数改为 `EventOptions` 对象；插件管理器新增 `plugins.bundle.settings` 插槽与「已安装」工作区；工作区 UI 与存储域改为按环境、按 id 记录 | 提供方类型声明与 rc.5 **逐字相同**；本插件使用的 `plugins.bundle.config`／`plugins.detail.actions`／`plugins.detail.badge` 插槽与 `PluginsSubject`、credentials 与 pluginManager remote、`SettingsSecretField`／`Switch`／`Button`／`Modal`／`Tag`／`StateDot`、configForms 与 `webServer.register` 契约均未变；插件不使用 `ctx.on`／`ctx.once` 与工作区接口；客户端 `inject` 仍用 `.` 写法，`4.2.2-alpha.3` 的归一化兼容让 `remote.credentials` 照旧生效（已实测），该兼容移除前需迁移到 `:` | 12/12 + 类型契约 |
| `0.4.0-alpha.2` | `cordis` 升到 `4.2.2-alpha.4`、`schemastery` 升到 `3.20.2-alpha.4`；`dsh-client-ui-input-trigger` 更名为 `dsh-client-input-trigger`；`dsh-web` 的 `types.ts` 与 `dsh-package-manifest`、`dsh-host-webserver`、`dsh-client-ui-slots`、`dsh-client-ui-settings`、`dsh-error` 相对 alpha.1 只差 `.d.ts` 的引号风格 | 提供方类型声明与 alpha.1 **逐字相同**；本插件使用的 `plugins.bundle.config`／`plugins.detail.section` 插槽与 `PluginsSubject`、credentials 与 pluginManager remote、`SettingsSecretField`／`Switch`／`Button`、configForms、`webServer.register` 与 client loader 契约均未变；重命名的 input-trigger 包本插件不使用 | 12/12 + 类型契约 |
| `0.4.0-alpha.3` | `dsh-client-modules` 增加宿主侧 boot-graph 排序与注入（`DshClientModuleManifest` 注册形状未变）；`dsh-client-ui-primitives` 调整输入模态与焦点环；`dsh-plugin-manager` 的 LLM 类型映射改在 `@deepseek-ai/dsh-llm/types` 声明；`dsh-api-remotes` 仅客户端构建产物变化 | 提供方类型声明与 alpha.2 **逐字相同**；本插件使用的插槽、credentials/pluginManager remote、primitives 组件、configForms、`webServer.register` 与 client loader 契约均未变；矩阵 12/12 + 类型契约 | 12/12 + 类型契约 |
| `0.4.0-rc.1` | `cordis` 升到 **4.3.0**、`schemastery` 升到 **3.21.0**；相对 alpha.3 只有 `dsh-client-modules` 构建产物变化，`dsh-web` 等其余相关包逐字相同 | 提供方类型声明与 alpha.3 **逐字相同**；cordis 4.3.0 下 `.`→`:` 归一化仍在（矩阵的客户端 inject 用例通过）；矩阵 12/12 + 类型契约 | 12/12 + 类型契约 |
| `0.4.0-rc.2` | `cordis` 仍为 `4.3.0`、`schemastery` 仍为 `3.21.0`；仅 `dsh` 新增升级指南（POSIX 新建文本文件默认 `0644`）及 `dsh-client-modules` 构建产物变化，其余 12 个相关包除 `package.json` 外逐字相同 | 提供方类型声明与 rc.1 **逐字相同**；本插件使用的插槽、remotes、primitives、configForms 与 `webServer.register` 契约未变；矩阵 12/12 + 类型契约 | 12/12 + 类型契约 |
| `0.4.1-alpha.1` | `cordis` 升到 **4.3.1-alpha.1**（弃用 `fiber.uid`/`assertActive()`、引入 `fiber.isDisposed`/`isLive`/`isReady` 与 `FiberError`、`fiber.signal` 进入 `UNLOADING` 时同步中止）、`schemastery` 升到 **3.21.1-alpha.1**；`dsh-api-remotes` 新增 `accountNotifications` remote；`dsh-client-ui-primitives` 新增 `DisclosureAccessoryProvider` 等导出；`dsh-client-locale`/`dsh-plugin-manager`/`dsh-client-modules` 迁移到 `fiber.isDisposed`/`isReady`/`isLive` | `dsh-web` 源码与类型声明与 rc.2 **逐字相同**；本插件不使用 `fiber.uid`/`assertActive()`/`CordisError`，`fiber.signal` 监听只中止本地控制器不改 fiber 状态；cordis 4.3.1-alpha.1 下 `.`→`:` 归一化仍在；插槽、credentials/pluginManager remote、primitives 与 `webServer.register` 契约均未变；矩阵 12/12 + 类型契约 | 12/12 + 类型契约 |

矩阵本身也被验证：`npm run test:hosts` 对每个宿主跑三组契约——提供方接口（10 条）、真实 `dsh-host-webserver` 上的路由注册与默认 `auth` 行为（预算可进程内读取、handler 路由在没有认证决策时返回 503 而不是 404、未注册路径 404、三条路径不可重复注册），以及客户端 `inject` 的关联服务键名（`. → :` 归一化是否还在）；再用该宿主的 `dsh-web` 类型做一次 `tsc` 契约检查。宿主树里没有官方 WebServer 时路由契约自动跳过（锁定的开发基线就是这种情况）。

`.github/workflows/host-matrix.yml` 每天 UTC 02:00（Asia/Shanghai 10:00）解析 `latest`／`next`／`alpha` 三个通道、安装隔离宿主重跑矩阵；最新发布不被 `engines.dsh`（含向前范围）接受时明确失败。范围放行让新 RC 无需逐版发插件即可安装，这条每日矩阵就是它的安全网：契约一旦变化，最迟一天内会暴露并进入适配。

2026-12-24 另做了一次**隔离安装真机验证**：在临时 `DSH_HOME` 里安装 `@deepseek-ai/dsh@0.4.0-alpha.1`，用 `link:` 装入本仓库后启动 `dsh web`——宿主接受该版本，bundle 补丁把 `web` 行切到 `free-first`／`local-first`，`/web-search/exa-budget` 与 `/web-search/github-update` 正常响应，插件详情页的「设置（Exa 搜索）」与「概述 → GitHub 版本」区块在真实浏览器里渲染，后者显示「已是最新 · 与 GitHub main 同步」。本节结论均来自这次实测；截图等证据留在项目的 `.temp/`，不随包发布。

未声明的只有 `0.2.3-alpha.1`–`alpha.3`：它们的变化都在 `dsh-tool-web` 层（参数错误改为带 `INVALID_ARGS` 的 `ToolArgsError`、DeepSeek 后端改依赖 `dsh-deepseek-auth`），不触达提供方接口，且已被 `alpha.4` 取代。**不是因为会坏而排除，而是因为没有逐个验证**：宁可明确拒绝，也不挂一个没跑过的「支持」。仍在这三个 alpha 上的用户升级到 `alpha.4` 即可安装。

Pi 侧同样按特性核对并已在 `1.12.0` 上完成全部离线验证：`1.5.0` 把工具参数校验换到 `@earendil-works/pi-schema`（只接受 JSON Schema 子集），本插件的入参与出参 schema 只用 Object／String／Integer／Boolean／Array／Optional／Union／Literal，不涉及 `Refine`／`BigInt`／`Undefined`／codec；`1.6.0` 起 `Component.render()` 返回类型放宽为 `readonly string[]`，自绘掩码输入 `MaskedInput` 兼容并在全屏视口下声明 `capturesViewportInput = true`；`1.9.0`–`1.12.0` 的系统提示词与 Codemode 演进方面，`web_search` 与 `web_fetch` 已声明 `promptSnippet`、`promptGuidelines` 与 `outputSchema`，成功时同时返回已脱敏的 `structuredContent`，供默认系统提示词展示与 Codemode 脚本强类型调用。





### Pi

准备好依赖后，从同一个目录执行。

```bash
pi install "$PWD"
```

也可以在 Pi 的 `settings.json` 中指定同一个本地目录。

```json
{
  "packages": [
    { "source": "/absolute/path/to/dsh-web-search", "extensions": ["pi.ts"] }
  ]
}
```

从 Git 安装时，可以将 `source` 设为 `git:github.com/Luca4Don3/dsh-web-search`。

#### 从旧版 `pi-extensions/extensions/web-search` 迁移

旧版扩展同样注册 `web_search`，两者同时启用会**工具重名冲突**。迁移步骤：

```bash
# 1. 确认旧版位置（Pi 会自动加载该目录下的扩展）
ls ~/.pi/agent/extensions/web-search

# 2. 移走旧版（保留备份便于回滚；不要直接删除）
#    必须移出 ~/.pi/agent/extensions/ —— Pi 会加载该目录下的每个子目录，
#    改名成 web-search.bak 仍在自动发现范围内，重名冲突不会解除。
mv ~/.pi/agent/extensions/web-search ~/.pi/agent/web-search.bak

# 3. 按上文准备本地依赖，再从新版检出目录安装
cd /absolute/path/to/dsh-web-search
pi install "$PWD"

# 4. 重启 Pi，确认只注册一份 web_search
```

若此前用 `pi install` 装过旧版，改用 `pi remove ~/pi-extensions/extensions/web-search` 卸载。
`/web-search-auth` 命令名保持不变，密钥配置与冷却状态无需迁移。

回滚：`mv ~/.pi/agent/web-search.bak ~/.pi/agent/extensions/web-search`。

备份目录只要仍在 `~/.pi/agent/extensions/` 之下就会被继续加载；
放到该目录的**同级**位置（如 `~/.pi/agent/`）才能真正停用。

如果此前已按旧版说明放在 `~/.pi/agent/extensions/web-search.bak`，
请补一步：`mv ~/.pi/agent/extensions/web-search.bak ~/.pi/agent/web-search.bak`。

安装后可用 `/web-search-auth` 管理密钥。环境变量优先于系统密钥库。

## 配置

### DSH（Cordis 配置）

| 字段 | 默认值 | 含义 |
| --- | --- | --- |
| `allowBillable` | `false` | 显式授权可能计费的通道 |
| `timeoutMs` | `25000` | 单请求预算，毫秒 |
| `totalTimeoutMs` | `90000` | 整次调用总预算，毫秒 |
| `maxResponseBytes` | `5242880` | 解压后响应体上限 |
| `maxChars` | `24000` | 模型可见正文字符预算 |
| `retries` | `1` | 网络或服务端错误重试次数 |
| `anonymousConcurrency` | `3` | 匿名阶段最大在途请求数（含对冲副本），`1` 为严格串行 |
| `anonymousHedge` | `true` | 是否启用对冲式并发：慢通道到点才复制一条，先返回者胜出 |
| `anonymousHedgeDelayMs` | 未设置 | 固定对冲延迟（毫秒）；留空时用该后端近期成功延迟的 p95 |
| `providerAffinity` | `true` | 是否让上一轮的匿名赢家短时间优先，减少通道抖动 |
| `cooldownOverrideMs` | 未设置 | 冷却覆盖，`0` 禁用冷却 |
| `stateDirectory` | `$DSH_HOME/config/web-search` | 冷却与额度账本目录 |
| `cacheTtlMs` | `0` | 成功结果内存缓存时长（毫秒，`0` 关闭） |
| `debugTiming` | `false` | 把每次通道尝试写入宿主日志与 `stateDirectory/timing.log` |
| `rateLimitPerMinute` | `60` | 每个 DSH 会话每分钟允许的搜索/抓取调用数；`0` 关闭，拿不到会话时全局共享 |
| `rateLimitBurst` | `30` | 令牌桶突发容量 |
| `exaMonthlyBudgetUsd` | `10` | Exa 月度赠金额度（美元），用尽后跳过密钥通道 |
| `exaDailyBudgetUsd` | `1` | Exa 每日计费上限（美元），`0` 表示不设上限 |
| `billableRequiresBudget` | `false` | 账本余额为 0 时是否连其他计费通道一并停用 |
| `searxngUrl` | 未设置 | 自建 SearXNG 根地址；留空则不启用该提供方 |
| `fetchTimeoutMs` | `20000` | 抓取总预算，毫秒 |
| `fetchMaxResponseBytes` | `5242880` | 抓取解压后响应体上限 |
| `fetchMaxChars` | `24000` | 抓取正文上限 |
| `fetchMaxRedirects` | `3` | 最大跳转次数 |

### Pi（环境变量）

| 字段 | 默认值 | 含义 |
| --- | --- | --- |
| `PI_WEB_SEARCH_ALLOW_BILLABLE` | `false` | 同 `allowBillable`，只接受 `true` / `false` |
| `PI_WEB_SEARCH_ALLOW_PAID` | 未设置 | 旧开关别名，与上一项冲突时报错 |
| `PI_WEB_SEARCH_TIMEOUT_MS` | `25000` | 单请求预算 |
| `PI_WEB_SEARCH_TOTAL_TIMEOUT_MS` | `90000` | 整次调用预算 |
| `PI_WEB_SEARCH_MAX_RESPONSE_BYTES` | `5242880` | 响应体上限 |
| `PI_WEB_SEARCH_RETRIES` | `1` | 重试次数，`0..3` |
| `PI_WEB_SEARCH_FREE_COOLDOWN_MS` | 未设置 | 固定冷却覆盖 |
| `PI_WEB_SEARCH_CACHE_TTL_MS` | `0` | 成功结果内存缓存时长（毫秒，`0` 关闭） |
| `PI_WEB_SEARCH_ANONYMOUS_HEDGE` | `true` | 匿名阶段是否启用对冲式并发；`0`／`false`／`off`／`no` 关闭 |
| `PI_WEB_SEARCH_EXA_MONTHLY_USD` | `10` | Exa 月度赠金额度（美元），`0` 表示不限 |
| `PI_WEB_SEARCH_EXA_DAILY_USD` | `1`（月度设为 `0` 时同为 `0`） | Exa 每日计费上限（美元），`0` 表示不限 |
| `SEARXNG_URL` | 未设置 | 自建 SearXNG 根地址；留空则不启用该提供方 |
| `PI_WEB_FETCH_TIMEOUT_MS` | `20000` | 抓取总预算 |
| `PI_WEB_FETCH_MAX_RESPONSE_BYTES` | `5242880` | 抓取响应体上限 |
| `PI_WEB_FETCH_MAX_CHARS` | `24000` | 抓取正文上限 |
| `PI_WEB_FETCH_MAX_REDIRECTS` | `3` | 最大跳转次数 |
| `PI_WEB_FETCH_REMOTE_FALLBACK` | `off` | 远程回退；当前只接受 `off`，设为 `jina` 会在任何请求前明确报错 |

密钥：`EXA_API_KEY`、`TAVILY_API_KEY`、`PARALLEL_API_KEY`、`FIRECRAWL_API_KEY`、`SERPAPI_API_KEY`。TinyFish 始终 keyless，不读取 `TINYFISH_API_KEY`。

### SearXNG（自建零成本兜底）

把 `SEARXNG_URL`（Pi）或 `searxngUrl`（DSH）指向自建实例根地址即可启用：

- 只走匿名通道，不读取任何密钥；
- 实例需要允许 JSON 输出（`search.formats` 包含 `json`），否则请求返回 HTML，插件会报协议错误；
- 未配置地址时该提供方既不出现在 `auto` 路由里，也不能被显式选择（报 `INVALID_CONFIG`）；
- 请求参数固定为 `format=json&language=zh-CN&safesearch=0`，不携带 Cookie 或认证头。

### Exa 密钥通道（$10 月度赠金）

Exa 的匿名通道是官方 MCP，受共享限流；配置 `EXA_API_KEY` 并显式授权计费后，密钥通道改走 REST `/search` 的 `lite` 档位：

- 密钥只放 `x-api-key` 请求头，不进入 URL、查询串或正文；
- `lite` 单价 $4/1k 请求（含前 10 条结果，带 `contents.highlights`）；Exa Starter 每月赠送 $10 额度（每月 1 日重置，无需绑定付款方式），约合 2,500 次搜索；
- `auto` / `fast` 为 $7/1k（旧 MCP 通道的默认档位），本插件的密钥通道不再使用它们；
- 额度耗尽时 Exa 返回 402，插件按 `quota_exhausted` 冷却并回退到其他通道。

计费授权默认关闭：DSH 在 Cordis 配置里设置 `allowBillable: true`，Pi 设置 `PI_WEB_SEARCH_ALLOW_BILLABLE=true`。

#### 在 DSH 插件页配置 Exa key

侧栏 **插件 → 已安装插件 → dsh-web-search → 配置**，在「网页搜索（Exa）」面板里粘贴 Exa API Key 并保存：

- 密钥写入 DSH 凭据域（`ctx.credentials`），宿主侧插件在每次搜索时读取；不会写入 `cordis.patch.yml`，也不会出现在日志里；
- 环境变量 `EXA_API_KEY` 仍然优先于凭据库；
- 同一面板可「清除」已保存的密钥；
- 面板里的「启用计费通道（allowBillable）」开关会写入该插件条目的配置，打开后才会使用密钥通道（默认关闭）；该字段是 volatile 配置，保存后立即生效，不需要重启宿主。

## 排障

### `configured web provider "free-first" is not registered`

这是 DSH 内核（`dsh-web`）的报错：配置里的提供方 id 与宿主进程的注册表对不上，含义是**当前宿主没有加载本插件**，不是搜索服务本身故障。

常见原因：

- 插件在宿主启动之后才安装、更新或被重新启用 —— profile 已变，进程内仍是旧树；
- 插件条目在启动时加载失败 —— 到「设置 → 插件」查看 `web-search` 条目的状态与诊断；
- 插件被禁用，但补丁里的 `searchProvider` / `fetchProvider` 仍指向 `free-first` / `local-first`。

处理顺序：

1. 完全退出 DSH（不是关闭窗口）再启动，然后重试；
2. 在「设置 → 插件」确认 `dsh-web-search` 已启用，且条目没有加载失败；
3. 只想先恢复搜索：在「设置 → 网页搜索」把提供方切回官方，不依赖本插件。

插件注册成功时会向宿主日志写入：

```text
dsh-web-search: 已注册搜索提供方 free-first 与抓取提供方 local-first
```

宿主日志里没有这条，就说明该进程没有加载插件。反过来，出现这条日志但搜索仍失败时，下一步应看额度、冷却与网络错误码（`WEB_SEARCH_*` / `WEB_FETCH_*`），而不是插件的加载状态。

禁用本插件之前，请先把网页搜索提供方切回官方，否则会留下指向 `free-first` / `local-first` 的悬空配置；重新启用后同样需要重启宿主。

## 安全与限制

- 未授权计费时不读取任何服务商密钥、凭据库或额度接口。
- 计费通道的使用只写宿主日志（含本月额度余量），不写入模型可见正文。
- 匿名通道全部失败且已授权计费时才延迟解析所需密钥，并在正文、来源、details 与落盘内容中统一脱敏。
- 只能通过环境变量或系统密钥库注入密钥；不提供明文文件回退。
- 响应体按解压后字节计数上限，超限立即中止请求，不返回部分结果。
- 冷却状态只保存 HMAC 作用域与冷却元数据，目录 `0700`、文件 `0600`。
- 搜索失败、超时或取消后也尝试保存已记录的冷却；收尾最多等待 250 毫秒，保存异常不替换原始搜索错误。
- 额度预检只回答「当前是否付得起」，不能证明账户免费，也不提供跨进程账单硬上限。
- 抓取拒绝私有段、回环、链路本地与云元数据地址，不执行网页脚本，不携带 Cookie。
- 抓取网络错误按系统错误码细分：DNS、连接拒绝、连接超时、证书、连接中断与不可达分别返回 `WEB_FETCH_DNS_FAILED`、`WEB_FETCH_CONNECTION_REFUSED`、`WEB_FETCH_CONNECTION_TIMEOUT`、`WEB_FETCH_CERTIFICATE_INVALID`、`WEB_FETCH_CONNECTION_INTERRUPTED`、`WEB_FETCH_NETWORK_UNREACHABLE`；无法归类时回退 `WEB_FETCH_NETWORK_ERROR`。
- 搜索结果按规范化 URL（忽略片段、跟踪参数与 www 差异）去重后做域名多样化排序：同一站点最多两条先出现，其余按原顺序保留，不丢结果。
- 查询中的 `site:` / `-site:` 作为来源硬过滤：`site:` 接受该域及其子域，`-site:` 优先；查询词仍原样发给上游。
- 同一查询的并发调用共享在途请求；只有所有等待者都取消时才中止共享的上游请求。
- Exa 免费通道的第三方正文前加不可信内容标记，并剥离控制字符；标记只降低提示注入风险，不把网页内容变成可信指令。
- 两个宿主的单元测试全部离线；这不等于真实桌面安装、真实密钥库写入或服务商网络验收。

## 开发验证

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm run check          # 严格类型检查
npm test               # DSH 兼容层 + Pi + 抓取全部离线用例
npm run check:artifacts
npm pack --dry-run
```

Pi 用例通过 `jiti` 直接加载 `src/` 下的源码，因此需要本机装有 Pi（提供 `jiti` 与 `typebox`）。CI 会先安装 `@earendil-works/pi-coding-agent` 再运行。

`npm run test:hosts` 默认使用锁定的开发基线 `0.2.2-rc.5`，包含官方 `searchReady()` 和 `fetchReady()` 契约、客户端 `inject` 键名检查与提供方类型契约；宿主树里装了 `dsh-host-webserver` 时还会跑真实路由契约。也可以传入其他官方隔离宿主的依赖目录。

```bash
npm run test:hosts -- /absolute/path/to/rc5/node_modules /absolute/path/to/alpha2/node_modules
```

`node scripts/host-matrix-latest.mjs` 是定时任务的本地入口：解析三个发布通道的最新版本、安装隔离宿主、跑矩阵，并检查 `engines.dsh` 是否覆盖最新发布。

`npm run smoke` 是手动匿名网络检查，不进入持续集成，不使用密钥或计费通道。

## 许可证

本项目采用 [MITNC-1.1（MIT + No Capture）许可证](LICENSE)，SPDX 标识为 `LicenseRef-MITNC-1.1`。MITNC 不是 OSI 认可的开源许可证，本项目属于 source-available；「禁止捕获条款」按行为排除那些在公开第三方作品上训练模型后、对合法科研/安全/AI 研究施加不对称限制或对前沿模型设置不对称 VIP 门槛的受控群体（不点名具体公司），同时保留独立开发者使用 AI 工具的正常权利。中文译文见[版权说明](NOTICE.md#mitnc-许可证中文译文)。
