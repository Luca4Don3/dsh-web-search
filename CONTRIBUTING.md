# 开发与发布

本文件记录具体操作步骤；约束与原则以 [AGENTS.md](AGENTS.md) 为准。

## 开发验证

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm run check          # 严格类型检查
npm test               # DSH 兼容层 + Pi + 抓取全部离线用例
npm run check:artifacts
npm pack --dry-run
```

- 临时资料、隔离宿主与日志放 `.temp/`（已 gitignore）。
- `npm run test:hosts` 默认使用锁定的开发基线；也可传入其它官方隔离宿主的依赖目录。
- `node scripts/host-matrix-latest.mjs` 解析 `latest`/`next`/`alpha` 三个通道、安装隔离宿主、跑矩阵，并检查 `engines.dsh` 是否接受最新发布。

## 版本提升

1. `package.json` 的 `version`，以及 `package-lock.json` 的顶层与 `packages[""].version`。
2. 两处 User-Agent 常量：`src/search/engine.ts`、`src/fetch/transport/http-client.ts`。
3. `npm run build` 重建 `lib/`（编译产物随源码提交）。
4. `node scripts/sync-badges.mjs .` 同步 README 与 `locale/detail.*.md` 的版本/许可徽章。
5. 推送前运行：`npm run check`、`npm run test:dsh`、`npm run test:pi`、`npm run check:artifacts`、`npm pack --dry-run`。
6. 正常提交并推送；`CI` 与 `Release discipline` 都必须通过。

发布包范围由 `package.json#files` 决定（`lib/`、`src/`、`client/`、`cordis.patch.yml`、`README.md`、`LICENSE`、`NOTICE.md`、`assets/`、`locale/`）。

## 新增 DSH 宿主版本

1. 解析版本：`npm view @deepseek-ai/dsh dist-tags` 或指定版本；确认要新增的是已发布版本。
2. 下载该版本与相关包：`@deepseek-ai/dsh`、`dsh-web`、`dsh-package-manifest`、`dsh-host-webserver`、`dsh-api-remotes`、`dsh-client-ui-plugin-manager`、`dsh-client-ui-primitives`、`dsh-client-locale`、`dsh-client-ui-slots`、`dsh-client-ui-settings`、`dsh-credentials`、`dsh-plugin-manager`、`dsh-client-modules`、`dsh-error`（`npm pack`；个别包 npm 元数据异常时可直接按 `dist.tarball` 下载）。
3. 逐包比对与上一版本的契约面：提供方类型、`plugins.detail.*`/`plugins.bundle.config` 插槽、credentials 与 pluginManager remote、primitives 导出、configForms、`webServer.register`、客户端 module loader。只有 `.d.ts` 引号风格差异可视为无变化；任何实质差异先适配再声明。
4. 隔离宿主矩阵：安装目标版本的 `dsh-web`/`dsh-tool-web`/`dsh-llm`/`dsh-system-prompt`/`dsh-tools`/`dsh-host-webserver` 到 `.temp/hosts/<version>`，然后 `node scripts/test-dsh-hosts.mjs .temp/hosts/<version>/node_modules`（提供方契约、真实 webServer 路由、客户端 inject 键名、类型契约）。
5. 更新声明：`engines.dsh` 与 `@deepseek-ai/dsh-web` peer 保持同一组（精确版本逐条列出；`0.3`/`0.4` 线的后续 RC 与正式版用 caret 向前范围）；`@deepseek-ai/cordis` peer 按宿主的 cordis 版本补充。
6. 更新 README 支持矩阵（逐版本行）与说明；范围声明必须出现在正文（`tests/host-matrix-doc.test.mjs` 会校验）。
7. 按「版本提升」发版；再跑一次 `node scripts/host-matrix-latest.mjs` 确认覆盖检查通过。

说明：宿主按 `semver.satisfies(runtimeVersion, engines.dsh, { includePrerelease: true })` 判定；`engines.dsh` 存在时 peer 依赖不参与判定。契约破坏时插件会在加载期抛 `WEB_SEARCH_UNSUPPORTED_HOST`，同时每日矩阵会在一天内暴露。

## 发布检查（GitHub Actions）

- `CI`：类型检查、DSH/Pi 离线用例、宿主矩阵、产物与打包检查。
- `Release discipline`：发布包文件变化但 `version` 未提升（或下降）时失败。
- `Host matrix (latest DSH)`：每天 UTC 02:00 解析 `latest`/`next`/`alpha` 并跑隔离宿主矩阵，最新发布不被 `engines.dsh` 接受时失败；可手动 `workflow_dispatch`。
