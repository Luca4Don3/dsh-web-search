# 项目维护约定

- 项目及包名固定为 `dsh-web-search`，同一仓库同时兼容 DSH 与 Pi 两个宿主。
- 用户明确要求：首版 `0.1.0` 必须推送，之后每次版本变更都完成验证、审计、正常提交与推送，不能只留在本地。
- 推送前必须运行全部离线测试（DSH 兼容层 + Pi + 抓取）、严格类型检查、打包收录检查与完整本地安全审计；活动发现或覆盖错误未精确解决时禁止推送。
- 禁止未经授权的明文回退、凭据读取、认证额度查询、计费请求、真实凭据库验收或 DSH／Pi 安装改动。
- 默认费用授权为关闭；匿名候选全部先于密钥候选；TinyFish 只有匿名通道。
- 内核（`src/search`、`src/fetch`、`src/quota`、`src/auth`）不得 import 任何宿主 API，宿主差异只允许出现在 `src/hosts/`。
- 不替换 DSH 模型工具或官方网页抓取；Pi 只新增 `web_search` 与 `web_fetch` 两个工具。
- 不把单元或运行时包验证宣传为桌面端或真实终端安装验收。
- 客户端 `inject` 的关联服务键名保持 `.` 写法，直到声明的最低宿主进入 `0.4.0` 线：`0.4.0-alpha.1` 依赖 cordis 的 `.`→`:` 归一化兼容，`tests/hosts/client-inject.test.mjs` 会在该兼容被移除时失败，届时同步迁移到 `remote:<命名空间>` 并收紧 `engines.dsh`。
- 不强制推送，不自动发布到 npm。敏感信息与用户配置不进入仓库。
- 临时资料、测试状态、日志、备份、打包产物和隔离环境都放项目 `.temp/`；不得为了审计通过删除、改名或隐藏证据。
- 无用户确认不得删除未知文件、覆盖用户状态、修改既有权限或服务。

## 版本与升级纪律

- **发布包内容变化必须升版本**：插件详情页的升级入口只比较 SemVer（`compareVersions(latest.version, installed) > 0`），版本号相同的内容变更不会触发更新提示。凡进入发布包的内容（`package.json#files`：`lib/`、`src/`、`client/`、`cordis.patch.yml`、`README.md`、`LICENSE`、`NOTICE.md`、`assets/`、`locale/`）发生实质变化——功能、修复、许可、面向用户的说明——都必须同时提升 `version`；只有纯错别字或注释类编辑可以不升版。不进入发布包的仓库内文件（本文件、`tests/`、`.github/`、开发脚本）的改动不需要为此单独发版。
- **CI 强制检查**：`Release discipline` 工作流会按本规则检查每个 push/PR 范围——发布包文件有变化但 `version` 未提升（或下降）时失败，并列出有变化的发布包文件；只改 `tests/`、`.github/`、`scripts/` 或本文件时不会触发。
- **版本提升的完整动作**：`package.json` 与 `package-lock.json`（两处 `version`）→ 两处 UA 常量（`src/search/engine.ts`、`src/fetch/transport/http-client.ts`）→ `npm run build` 重建 `lib/` → `node scripts/sync-badges.mjs .` 同步徽章；推送前跑 `npm run check`、`test:dsh`、`test:pi`、`check:artifacts`、`npm pack --dry-run`。
- **已安装副本只走应用内升级**：优先用插件详情页的「升级到 x」（`pluginManager.updateBundle`，会热重载或返回 `restart-required`）。不要在 DSH 运行中直接替换 profile 的 `node_modules`：手动替换后磁盘版本会领先运行版本，管理器会以 “x is not a version newer than the installed x” 拒绝同版本安装，界面也会按运行版本给出无效的升级按钮（0.11.25 的失败即由此产生）。确实要手动安装（`link:` 或隔离验证）时，装完立即重启宿主，不要再用界面升级同一版本。
- **发布后按矩阵补宿主声明**：`.github/workflows/host-matrix.yml` 会在最新 DSH 发布未被 `engines.dsh` 覆盖时失败；按它提示补逐版本核对与声明，不靠「没有报错」推断兼容。

本文件是仓库里唯一的 agent 指令来源；根目录与 `.github/` 下其它指令文件都是指向本文件的软链接，只维护本文件，不要复制内容。
