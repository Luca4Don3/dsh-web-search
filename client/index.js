/**
 * DSH 客户端半侧：在「插件 → dsh-web-search → 配置」里管理 Exa API Key、
 * 计费开关、本月额度与冷却。
 *
 * 视觉严格对齐 DSH 官方设置页（参考 dsh-client-ui-settings-web-search 的卡片）：
 * 标题 14/500、说明 13 次级色、字段面板用 bg-module-platform 灰底 + 0.5px 分隔线、
 * 提示 12 三级色；输入框、开关、按钮、标签全部来自官方 primitives，不自绘控件。
 * 密钥经 DSH 凭据域读写，客户端从不本地保存明文。
 */
window.__ModuleLoader__.load({
	id: "dsh-web-search",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		const React = require("react");
		let primitives;
		try { primitives = require("@deepseek-ai/dsh-client-ui-primitives"); } catch { primitives = undefined; }
		const Button = primitives?.Button ?? "button";
		const Modal = primitives?.Modal;
		const Tag = primitives?.Tag;
		const StateDot = primitives?.StateDot;
		const h = React.createElement;
		const NS = "dsh-web-search.settings";
		const REF = "EXA_API_KEY";
		const ENTRY = "web-search";
		const STYLE_ID = "dsh-web-search-panel-style";
		const UPDATE_STORAGE_KEY = "dsh-web-search:self-update";
		const UPDATE_OVERLAY_ID = "dsh-web-search-self-update-overlay";
		const UPDATE_MARKER_TTL_MS = 5 * 60_000;

		const zh = {
			title: "Exa 搜索",
			description: "配置 API Key 后，启用计费通道时使用 Exa lite 档位（$4/1k 请求）。密钥写入 DSH 凭据库，不进入配置文件或日志。",
			keyLabel: "Exa API Key",
			keyHint: "在 dashboard.exa.ai 创建；可用环境变量 EXA_API_KEY 覆盖，环境变量优先。",
			configured: "已配置",
			unset: "未配置",
			readonly: "凭据库不可写",
			debugTitle: "调试日志",
			debugHint: "把每次通道尝试的耗时写进宿主日志，并追加到状态目录的 timing.log，用于排查「这次搜索为什么慢」。",
			billingTitle: "启用计费通道",
			billingHint: "关闭时只使用匿名通道；打开后，匿名通道全部失败才会使用上面的密钥。保存后立即生效。",
			budgetTitle: "本月额度",
			budgetRemaining: (value) => `剩余 ${value}`,
			budgetTodayTitle: "今日额度",
			budgetTodayUsage: (spent, limit) => `今日已用 ${spent} / ${limit}`,
			budgetEmpty: "额度已用完，Exa 计费通道暂不参与查询；额度恢复后自动接回。",
			save: "保存密钥",
			clear: "清除密钥",
			clearCooldown: "清除冷却",
			saving: "保存中…",
			saved: "已保存",
			cleared: "已清除",
			empty: "请先填入 API Key",
			saveFailed: "保存失败，请检查密钥格式或凭据库状态",
			clearFailed: "清除失败，请稍后重试",
			billingFailed: "计费开关保存失败，请重试",
			debugFailed: "调试开关保存失败，请重试",
			loading: "读取中…",
			loadFailed: "读取凭据状态失败，可尝试重新打开本页",
			cooldownCleared: (count) => (count > 0 ? `已清除 ${count} 个通道的冷却` : "当前没有处于冷却的通道"),
			cooldownFailed: "清除冷却失败，请重试",
			footnote: "Exa Starter 每月赠送 $10，约 2,500 次 lite 搜索。",
			updateTitle: "更新 dsh-web-search",
			updateDesc: "从 GitHub main 检查版本并由 DSH 插件管理器安全热更新。",
			updateBadgeAvailable: "可更新",
			updateSource: "安装来源",
			latestCommit: "最新提交",
			checkUpdate: "检查更新",
			checkingUpdate: "检查中…",
			updateNow: "升级到 {version}",
			confirmUpdate: "更新",
			cancel: "取消",
			updateClose: "关闭",
			updateFinish: "完成",
			updateRetry: "重试",
			updating: "正在更新…",
			updateBusyHint: "正在从 GitHub main 安装 {version}… 期间插件会短暂卸载并重装，请勿关闭或重启 DSH。",
			upToDate: "已是最新版本",
			updateConfirmHint: "将从 {from} 更新到 {to}（来自 GitHub main）。DSH 热更新会先卸载旧版再安装新版，期间插件页会短暂刷新，请等待完成提示。",
			updateOverlayTitle: "正在更新 dsh-web-search",
			updateOverlayRunning: "正在从 GitHub main 安装 {version}… 期间插件会短暂从列表消失，请勿关闭或重启 DSH。",
			updateOverlayReinstall: "重新安装 {version}",
			updateOverlayRestoreFailed: "安装失败且自动回滚也未成功，插件当前已从配置中移除。可点击下方按钮重新安装，或手动运行 dsh plugin add。",
			updateAppliedTitle: "已更新到 {version}",
			updateApplied: "新版本已经开始运行。",
			updateRestartTitle: "已更新到 {version}",
			updateRestartRequired: "重启 DSH 后生效。",
			updateInstalled: "更新已安装。",
			updateRestartPending: "已安装 {installed}，重启 DSH 后生效（当前运行 {running}）",
			updateFailed: "更新失败。",
			updateUnknown: "未知",
			updateUnavailable: "无法连接宿主检查更新。",
			updateCheckedAt: (time) => `上次检查于 ${time}`,
			updateJustNow: "刚刚",
			updateMinsAgo: (n) => `${n} 分钟前`,
			updateHoursAgo: (n) => `${n} 小时前`,
			updateDaysAgo: (n) => `${n} 天前`,
			updateRepoLink: "查看 GitHub 仓库",
			updateCommitLink: "在 GitHub 查看此提交",
		};
		const en = {
			title: "Exa search",
			description: "With an API key, billing-enabled requests use Exa's lite tier ($4 per 1k). The key goes to the DSH credential store, never to config files or logs.",
			keyLabel: "Exa API key",
			keyHint: "Create one at dashboard.exa.ai; the EXA_API_KEY environment variable still takes precedence.",
			configured: "Configured",
			unset: "Not configured",
			readonly: "Credential store is read-only",
			debugTitle: "Debug timing",
			debugHint: "Write one line per channel attempt to the host log and to timing.log in the state directory, to find out why a search was slow.",
			billingTitle: "Allow billable channels",
			billingHint: "When off, only anonymous channels run; when on, the key above is used after anonymous channels fail. Takes effect immediately.",
			budgetTitle: "This month",
			budgetRemaining: (value) => `${value} left`,
			budgetTodayTitle: "Today",
			budgetTodayUsage: (spent, limit) => `Today ${spent} of ${limit}`,
			budgetEmpty: "Budget exhausted: the Exa billable channel is paused and returns automatically once credit is available.",
			save: "Save key",
			clear: "Clear key",
			clearCooldown: "Clear cooldowns",
			saving: "Saving…",
			saved: "Saved",
			cleared: "Cleared",
			empty: "Enter an API key first",
			saveFailed: "Save failed; check the key format or the credential store",
			clearFailed: "Clear failed; try again",
			billingFailed: "Could not save the billing switch; try again",
			debugFailed: "Could not save the debug switch; try again",
			loading: "Loading…",
			loadFailed: "Could not read the credential status; reopen this page",
			cooldownCleared: (count) => (count > 0 ? `Cleared cooldowns for ${count} channel(s)` : "No channel is cooling down"),
			cooldownFailed: "Could not clear cooldowns; try again",
			footnote: "Exa Starter grants $10 per month, about 2,500 lite searches.",
			updateTitle: "Update dsh-web-search",
			updateDesc: "Checks GitHub main and hot-reloads through the DSH plugin manager.",
			updateBadgeAvailable: "Update available",
			updateSource: "Source",
			latestCommit: "Latest commit",
			checkUpdate: "Check for updates",
			checkingUpdate: "Checking…",
			updateNow: "Upgrade to {version}",
			confirmUpdate: "Update",
			cancel: "Cancel",
			updateClose: "Close",
			updateFinish: "Done",
			updateRetry: "Retry",
			updating: "Updating…",
			updateBusyHint: "Installing {version} from GitHub main… The plugin will briefly unload and reinstall; do not close or restart DSH.",
			upToDate: "Up to date",
			updateConfirmHint: "Will update from {from} to {to} from GitHub main. DSH HMR briefly removes the old version before installing the new one; please wait for completion.",
			updateOverlayTitle: "Updating dsh-web-search",
			updateOverlayRunning: "Installing {version} from GitHub main… The plugin will briefly disappear from the list; do not close or restart DSH.",
			updateOverlayReinstall: "Reinstall {version}",
			updateOverlayRestoreFailed: "Update failed and automatic rollback also failed; the plugin is currently removed. Click below to reinstall or run dsh plugin add.",
			updateAppliedTitle: "Updated to {version}",
			updateApplied: "The new version is now running.",
			updateRestartTitle: "Updated to {version}",
			updateRestartRequired: "Restart DSH to finish applying this update.",
			updateInstalled: "Update installed.",
			updateRestartPending: "Installed {installed}; restart DSH to apply (running {running})",
			updateFailed: "Update failed.",
			updateUnknown: "Unknown",
			updateUnavailable: "Cannot reach the host to check GitHub.",
			updateCheckedAt: (time) => `Checked ${time}`,
			updateJustNow: "Just now",
			updateMinsAgo: (n) => `${n}m ago`,
			updateHoursAgo: (n) => `${n}h ago`,
			updateDaysAgo: (n) => `${n}d ago`,
			updateRepoLink: "Open GitHub repository",
			updateCommitLink: "View commit on GitHub",
		};

		/**
		 * 尺寸与颜色逐条取自官方 WebSearchCard.module.css：
		 * sectionTitle / field / panel / hint / link。只保留必要的布局，控件由 primitives 提供。
		 */
		const CSS = `
/* 中文界面字体：macOS 用苹方，Windows 用 MiSans（未安装时退到微软雅黑），
   其余平台退回系统无衬线。原生 button/input 不继承字体，必须显式重置，
   否则控件会落回 Arial，与旁边的中文标签不是同一套字形。 */
.ws-section {
	display: flex;
	flex-direction: column;
	font-family: "PingFang SC", "MiSans", "MiSans VF", "Microsoft YaHei", "Noto Sans SC", "Source Han Sans SC", system-ui, -apple-system, sans-serif;
	-webkit-font-smoothing: antialiased;
}
.ws-section button,
.ws-section input,
.ws-section textarea,
.ws-section select {
	font-family: inherit;
	font-feature-settings: inherit;
	letter-spacing: inherit;
}
.ws-title { margin: 0; font-size: 14px; font-weight: 500; line-height: 20px; color: var(--dsw-alias-label-primary); }
.ws-desc { margin: 8px 0 0; font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.ws-panel { display: flex; flex-direction: column; padding: 0 16px; margin-top: 16px; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-module-platform); }
.ws-field { display: flex; flex-direction: column; gap: 6px; padding: 12px 0; }
.ws-panel > * + .ws-field { border-top: 0.5px solid var(--dsw-alias-border-l2); }
.ws-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 0; }
.ws-panel > * + .ws-row { border-top: 0.5px solid var(--dsw-alias-border-l2); }
.ws-label { font-size: 13px; font-weight: 500; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.ws-metric { display: flex; align-items: baseline; gap: 6px; font-variant-numeric: tabular-nums; }
.ws-metric-value { font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-primary); font-weight: 500; }
.ws-metric-sep { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-border-l3); }
.ws-hint { margin: 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }
.ws-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 16px; }
.ws-status { font-size: 12px; line-height: 1.5; }
.ws-status[data-tone="ok"] { color: var(--dsw-alias-label-secondary); }
.ws-status[data-tone="error"] { color: var(--dsw-alias-state-error-primary, var(--dsw-alias-label-error)); }
.ws-status[data-tone="muted"] { color: var(--dsw-alias-label-tertiary); }
.ws-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 12px; font-variant-numeric: tabular-nums; }
.ws-warning { margin: 12px 0 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-state-warn-label, var(--dsw-alias-label-secondary)); }
.ws-footnote { margin: 12px 0 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }
/* 顶部插件操作区与更新对话框：对齐 DSH 原生 npm 更新样式（PluginManagerPage / UpdateDialog） */
.ws-ghu-action {
	padding: 0 12px;
	font-size: 13px;
	line-height: 20px;
}
.ws-ghu-note {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	font-size: 12px;
	line-height: 1.4;
	color: var(--dsw-alias-label-tertiary);
	max-width: 320px;
}
.ws-ghu-note[data-tone="ok"] { color: var(--dsw-alias-state-success-primary, var(--dsw-static-green-500, #16a34a)); }
.ws-ghu-note[data-tone="warn"] { color: var(--dsw-alias-state-warn-label, var(--dsw-static-yellow-500, #d97706)); }
.ws-ghu-note[data-tone="error"] { color: var(--dsw-alias-state-error-primary, var(--dsw-alias-label-error, #dc2626)); }
.ws-ghu-note-text {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.ws-ghu-tag {
	display: inline-flex;
	align-items: center;
	height: 20px;
	padding: 0 8px;
	border-radius: 999px;
	font-size: 11px;
	font-weight: 500;
	line-height: 1;
	white-space: nowrap;
	color: var(--dsw-alias-state-business-primary, var(--dsw-static-blue-500, #3b82f6));
	background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 13%, transparent);
}
.ws-ghu-spinner {
	display: inline-block;
	width: 12px;
	height: 12px;
	border-radius: 50%;
	border: 1.5px solid currentColor;
	border-top-color: transparent;
	flex-shrink: 0;
	animation: ws-ghu-spin 0.8s linear infinite;
}
.ws-ghu-mono {
	font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace);
	font-variant-numeric: tabular-nums;
}
.ws-ghu-dialog { width: min(460px, 100%); max-height: min(800px, 100%); }
.ws-ghu-body {
	display: flex;
	flex-direction: column;
	gap: 16px;
	min-width: 0;
}
.ws-ghu-versions {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 16px;
	padding: 20px 16px;
	border-radius: var(--dsw-radius-md);
	background: var(--dsw-alias-bg-module-platform);
	color: var(--dsw-alias-label-tertiary);
}
.ws-ghu-ver { font-size: 16px; font-weight: 500; line-height: 24px; color: var(--dsw-alias-label-primary); }
.ws-ghu-ver[data-old] { color: var(--dsw-alias-label-tertiary); }
.ws-ghu-facts {
	display: flex;
	flex-direction: column;
	gap: 8px;
	margin: 0;
}
.ws-ghu-fact {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 12px;
	font-size: 13px;
	line-height: 20px;
}
.ws-ghu-fact dt { margin: 0; flex-shrink: 0; color: var(--dsw-alias-label-tertiary); }
.ws-ghu-fact dd {
	margin: 0;
	min-width: 0;
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 6px;
	flex-wrap: wrap;
	color: var(--dsw-alias-label-primary);
	text-align: right;
}
.ws-ghu-link {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	color: var(--dsw-alias-label-primary);
	text-decoration: none;
}
.ws-ghu-link:hover { text-decoration: underline; }
.ws-ghu-commit-chip {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 1px 6px;
	border-radius: var(--dsw-radius-sm, 6px);
	border: 0.5px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2));
	background: var(--dsw-alias-bg-layer-2, transparent);
	color: var(--dsw-alias-label-secondary);
	font-size: 12px;
	line-height: 18px;
	text-decoration: none;
}
.ws-ghu-commit-chip:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l4, var(--dsw-alias-border-l3)); }
.ws-ghu-commit-msg {
	font-size: 12.5px;
	color: var(--dsw-alias-label-secondary);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	max-width: 280px;
}
.ws-ghu-time { font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.ws-ghu-text { margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
.ws-ghu-outcome {
	display: flex;
	align-items: flex-start;
	gap: 10px;
	padding: 12px 14px;
	border-radius: var(--dsw-radius-md);
	background: var(--dsw-alias-bg-module-platform);
}
.ws-ghu-outcome-icon { flex-shrink: 0; margin-top: 2px; display: inline-flex; }
.ws-ghu-outcome[data-tone="ok"] .ws-ghu-outcome-icon { color: var(--dsw-alias-state-success-primary, var(--dsw-static-green-500, #16a34a)); }
.ws-ghu-outcome[data-tone="warn"] .ws-ghu-outcome-icon { color: var(--dsw-alias-state-warn-label, var(--dsw-static-yellow-500, #d97706)); }
.ws-ghu-outcome[data-tone="error"] .ws-ghu-outcome-icon { color: var(--dsw-alias-state-error-primary, var(--dsw-alias-label-error, #dc2626)); }
.ws-ghu-outcome[data-tone="busy"] .ws-ghu-outcome-icon { color: var(--dsw-alias-label-secondary); }
.ws-ghu-outcome-text { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.ws-ghu-outcome-title { font-size: 13px; font-weight: 500; line-height: 20px; color: var(--dsw-alias-label-primary); }
.ws-ghu-outcome-detail { font-size: 12.5px; line-height: 18px; color: var(--dsw-alias-label-secondary); word-break: break-word; }
.ws-ghu-fallback-mask {
	position: fixed;
	inset: 0;
	z-index: 1000;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16px;
	background: rgba(0, 0, 0, 0.45);
}
.ws-ghu-fallback-card {
	width: min(460px, 100%);
	padding: 20px;
	border-radius: var(--dsw-radius-lg, 12px);
	background: var(--dsw-alias-bg-layer-1, #fff);
	border: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.25));
	display: flex;
	flex-direction: column;
	gap: 16px;
}
.ws-ghu-fallback-title { margin: 0; font-size: 15px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.ws-ghu-fallback-footer { display: flex; justify-content: flex-end; gap: 8px; }
@keyframes ws-ghu-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
	.ws-ghu-spinner { animation: none; }
}
`;
		function ensureStyles() {
			if (typeof document === "undefined") return () => {};
			let style = document.getElementById(STYLE_ID);
			if (style !== null) {
				if (style.textContent !== CSS) style.textContent = CSS;
				return () => { style.remove(); };
			}
			style = document.createElement("style");
			style.id = STYLE_ID;
			style.textContent = CSS;
			document.head.appendChild(style);
			return () => { style.remove(); };
		}

		/**
		 * 归一化凭据视图。
		 *
		 * 远端 describe 的入参是 ref 数组、返回按 ref 建键的映射；这里同时容忍
		 * 单条视图，避免旧宿主形态让面板整体报错。
		 */
		function normalizeCredential(response, ref) {
			if (!response || response.ok !== true) return undefined;
			const value = response.value;
			if (!value || typeof value !== "object") return { configured: false, writable: true };
			const nested = value[ref];
			if (nested && typeof nested === "object") return nested;
			if (typeof value.configured === "boolean") return value;
			const first = Object.values(value).find((item) => item && typeof item === "object");
			return first ?? { configured: false, writable: true };
		}

		/** Exa 面板：官方设置页的分节 + 灰底字段面板 + 底部操作行。 */
		function ExaPanel(props) {
			const t = props.t;
			ensureStyles();
			const [state, setState] = React.useState({
				phase: "loading",
				configured: false,
				writable: true,
				draft: "",
				allowBillable: false,
				debugTiming: false,
				togglingBilling: false,
				togglingDebug: false,
				status: null,
				tone: "muted",
				budget: undefined,
			});
			const patch = (next) => setState((current) => ({ ...current, ...next }));

			const refresh = React.useCallback(async (isCancelled = () => false) => {
				let view;
				try { view = await props.describe(); } catch (error) {
					// 面板只显示一句人话，原始原因留给页面控制台，便于下次定位。
					props.log?.("credentials.describe failed", error);
					view = undefined;
				}
				if (isCancelled()) return;
				if (view === undefined) {
					patch({ phase: "ready", status: t("loadFailed"), tone: "error" });
					return;
				}
				let allowBillable = false;
				try { allowBillable = props.allowBillable() === true; } catch { allowBillable = false; }
				let debugTiming = false;
				try { debugTiming = props.debugTiming() === true; } catch { debugTiming = false; }
				let budget;
				try { budget = await props.budget(); } catch { budget = undefined; }
				if (isCancelled()) return;
				setState((current) => ({
					...current,
					phase: "ready",
					configured: view.configured === true,
					writable: view.writable !== false,
					allowBillable,
					debugTiming,
					budget,
					// 刷新成功后清除滞留的「读取失败」红字，保留「已保存/已清除」等成功提示。
					...(current.tone === "error" && current.status === t("loadFailed") ? { status: null, tone: "muted" } : {}),
				}));
			}, [props.describe, props.allowBillable, props.debugTiming, props.budget, t]);

			React.useEffect(() => {
				let cancelled = false;
				void refresh(() => cancelled);
				return () => { cancelled = true; };
			}, [refresh]);

			const busy = state.phase === "saving";
			const locked = state.writable === false;
			const canSave = !busy && !locked && state.draft.trim().length > 0;

			const onSave = async () => {
				const value = state.draft.trim();
				if (value.length === 0) { patch({ status: t("empty"), tone: "error" }); return; }
				patch({ phase: "saving", status: t("saving"), tone: "muted" });
				try {
					const result = await props.set(value);
					// RemoteResult 的拒绝不抛异常：只有传输失败才 reject，业务拒绝走 {ok:false}。
					// 忽略它会让只读凭据库、非法字符等场景显示「已保存」并清空用户输入。
					if (result !== undefined && result !== null && result.ok === false) {
						patch({ phase: "ready", status: t("saveFailed"), tone: "error" });
						return;
					}
					patch({ phase: "ready", draft: "", status: t("saved"), tone: "ok" });
					await refresh();
				} catch {
					patch({ phase: "ready", status: t("saveFailed"), tone: "error" });
				}
			};
			const onClear = async () => {
				patch({ phase: "saving", status: t("saving"), tone: "muted" });
				try {
					const result = await props.unset();
					if (result !== undefined && result !== null && result.ok === false) {
						patch({ phase: "ready", status: t("clearFailed"), tone: "error" });
						return;
					}
					patch({ phase: "ready", draft: "", status: t("cleared"), tone: "ok" });
					await refresh();
				} catch {
					patch({ phase: "ready", status: t("clearFailed"), tone: "error" });
				}
			};
			const onClearCooldown = async () => {
				patch({ phase: "saving", status: t("saving"), tone: "muted" });
				let cleared;
				try { cleared = await props.clearCooldowns(); } catch { cleared = undefined; }
				if (cleared === undefined) {
					patch({ phase: "ready", status: t("cooldownFailed"), tone: "error" });
					return;
				}
				patch({ phase: "ready", status: t("cooldownCleared")(cleared), tone: cleared > 0 ? "ok" : "muted" });
			};
			const onToggleDebug = async (next) => {
				if (state.togglingDebug) return;
				patch({ debugTiming: next, togglingDebug: true, status: null, tone: "muted" });
				try {
					const saved = await props.setDebugTiming(next);
					if (saved === false) throw new Error("not saved");
					patch({ togglingDebug: false });
				} catch {
					patch({ debugTiming: !next, togglingDebug: false, status: t("debugFailed"), tone: "error" });
				}
			};

			const onToggleBilling = async (next) => {
				if (state.togglingBilling) return;
				// 开关即时落盘：与官方设置页的开关一致，不额外要求点保存；保存期间防重入。
				patch({ allowBillable: next, togglingBilling: true, status: null, tone: "muted" });
				try {
					const saved = await props.setAllowBillable(next);
					if (saved === false) throw new Error("not saved");
					patch({ togglingBilling: false });
				} catch {
					patch({ allowBillable: !next, togglingBilling: false, status: t("billingFailed"), tone: "error" });
				}
			};

			const stateLabel = state.phase === "loading" ? t("loading") : state.configured ? t("configured") : t("unset");
			const budget = state.budget;
			const budgetEmpty = budget !== undefined && (
				(budget.limitUsd > 0 && budget.remainingUsd <= 0)
				|| (typeof budget.dailyLimitUsd === "number" && budget.dailyLimitUsd > 0 && budget.spentTodayUsd >= budget.dailyLimitUsd)
			);

			return h("section", { className: "ws-section" },
				h("h4", { className: "ws-title" }, t("title")),
				h("p", { className: "ws-desc" }, t("description")),
				h("div", { className: "ws-panel" },
					h("div", { className: "ws-field" },
						h(primitives.SettingsSecretField, {
							id: "web-search-exa-key",
							label: t("keyLabel"),
							hint: locked ? t("readonly") : t("keyHint"),
							text: state.draft,
							disabled: busy || locked,
							configured: state.configured,
							stateLabel,
							onEdit: (text) => patch({ draft: text, status: null, tone: "muted" }),
						}),
					),
					h("div", { className: "ws-row" },
						h("div", { className: "ws-field", style: { padding: 0 } },
							h("span", { className: "ws-label" }, t("billingTitle")),
							h("p", { className: "ws-hint" }, t("billingHint")),
						),
						h(primitives.Switch, {
							checked: state.allowBillable,
							disabled: busy || state.togglingBilling,
							label: t("billingTitle"),
							onChange: onToggleBilling,
						}),
					),
					// 额度与凭据字段同构：标签在上、数值在下，靠标签行而非对齐方式区分层级。
					h("div", { className: "ws-row" },
						h("div", { className: "ws-field", style: { padding: 0 } },
							h("span", { className: "ws-label" }, t("debugTitle")),
							h("p", { className: "ws-hint" }, t("debugHint")),
						),
						h(primitives.Switch, {
							checked: state.debugTiming,
							disabled: busy || state.togglingDebug,
							label: t("debugTitle"),
							onChange: onToggleDebug,
						}),
					),
					budget === undefined ? null : h("div", { className: "ws-field" },
						h("span", { className: "ws-label" }, t("budgetTitle")),
						h("div", { className: "ws-metric" },
							h("span", { className: "ws-metric-value" }, "$" + budget.spentUsd.toFixed(2)),
							budget.limitUsd > 0 ? h("span", { className: "ws-metric-sep" }, "/") : null,
							budget.limitUsd > 0 ? h("span", { className: "ws-metric-value" }, "$" + budget.limitUsd.toFixed(2)) : null,
							budget.limitUsd > 0 ? h("span", { className: "ws-hint" }, t("budgetRemaining")("$" + budget.remainingUsd.toFixed(2))) : null,
						),
						typeof budget.dailyLimitUsd === "number" && budget.dailyLimitUsd > 0
							? h("p", { className: "ws-hint" }, t("budgetTodayUsage")(
								"$" + budget.spentTodayUsd.toFixed(2),
								"$" + budget.dailyLimitUsd.toFixed(2),
							))
							: null,
					),
				),
				budgetEmpty ? h("p", { className: "ws-warning", role: "status" }, t("budgetEmpty")) : null,
				h("div", { className: "ws-actions" },
					h(primitives.Button, { disabled: !canSave, onClick: onSave }, busy ? t("saving") : t("save")),
					h(primitives.Button, {
						variant: "outline",
						disabled: busy || locked || !state.configured,
						onClick: onClear,
					}, t("clear")),
					h(primitives.Button, { variant: "outline", disabled: busy, onClick: onClearCooldown }, t("clearCooldown")),
					state.status === null ? null : h("span", {
						className: "ws-status",
						"data-tone": state.tone,
						role: state.tone === "error" ? "alert" : "status",
					}, state.status),
				),
				h("p", { className: "ws-footnote" }, t("footnote")),
			);
		}

		/** 版本号比较（SemVer 2.0）：核心数字段优先，稳定版高于同号预发布版，预发布数字段按数值比较。 */
		function compareVersions(a, b) {
			const parse = (value) => {
				const withoutBuild = String(value).split("+", 1)[0];
				const dash = withoutBuild.indexOf("-");
				const coreStr = dash === -1 ? withoutBuild : withoutBuild.slice(0, dash);
				const preStr = dash === -1 ? undefined : withoutBuild.slice(dash + 1);
				return {
					core: coreStr.split(".").map((part) => Number.parseInt(part, 10) || 0),
					pre: preStr === undefined || preStr === "" ? undefined : preStr.split("."),
				};
			};
			const left = parse(a);
			const right = parse(b);
			for (let index = 0; index < 3; index++) {
				const x = left.core[index] ?? 0;
				const y = right.core[index] ?? 0;
				if (x !== y) return x > y ? 1 : -1;
			}
			if (left.pre === undefined && right.pre === undefined) return 0;
			if (left.pre === undefined) return 1;
			if (right.pre === undefined) return -1;
			const count = Math.max(left.pre.length, right.pre.length);
			for (let index = 0; index < count; index++) {
				const lp = left.pre[index];
				const rp = right.pre[index];
				if (lp === undefined) return -1;
				if (rp === undefined) return 1;
				if (lp === rp) continue;
				const lNum = /^\d+$/.test(lp);
				const rNum = /^\d+$/.test(rp);
				if (lNum && rNum) return Number(lp) > Number(rp) ? 1 : -1;
				if (lNum !== rNum) return lNum ? -1 : 1;
				return lp > rp ? 1 : -1;
			}
			return 0;
		}

		function formatVersion(value) {
			if (typeof value !== "string" || value.trim() === "") return null;
			return value.startsWith("v") ? value : `v${value}`;
		}

		function formatClockTime(iso) {
			if (typeof iso !== "string") return null;
			const date = new Date(iso);
			if (Number.isNaN(date.getTime())) return null;
			const pad = (n) => String(n).padStart(2, "0");
			return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
		}

		function formatText(entry, arg) {
			return typeof entry === "function" ? entry(arg) : String(entry ?? "");
		}

		function formatCommitTime(iso, t) {
			if (typeof iso !== "string") return null;
			const date = new Date(iso);
			if (Number.isNaN(date.getTime())) return null;
			const diffMs = Date.now() - date.getTime();
			const pad = (n) => String(n).padStart(2, "0");
			const full = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
			if (diffMs < 0 || diffMs >= 7 * 86_400_000) return { label: `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`, title: full };
			const mins = Math.floor(diffMs / 60_000);
			if (mins < 1) return { label: t("updateJustNow"), title: full };
			if (mins < 60) return { label: formatText(t("updateMinsAgo"), String(mins)), title: full };
			const hours = Math.floor(mins / 60);
			if (hours < 24) return { label: formatText(t("updateHoursAgo"), String(hours)), title: full };
			return { label: formatText(t("updateDaysAgo"), String(Math.floor(hours / 24))), title: full };
		}

		function svgIcon(size, paths) {
			return h("svg", {
				width: size,
				height: size,
				viewBox: "0 0 16 16",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.5,
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": true,
			}, ...paths);
		}

		const iconGitCommit = () => svgIcon(12, [
			h("circle", { key: "c", cx: 8, cy: 8, r: 2.6 }),
			h("line", { key: "l", x1: 1.5, y1: 8, x2: 5.4, y2: 8 }),
			h("line", { key: "r", x1: 10.6, y1: 8, x2: 14.5, y2: 8 }),
		]);
		const iconExternal = () => svgIcon(11, [
			h("path", { key: "a", d: "M6 3.5h6.5V10" }),
			h("path", { key: "b", d: "M12.5 3.5L4.5 11.5" }),
		]);
		const iconArrowUp = () => svgIcon(13, [
			h("path", { key: "p", d: "M8 2.5L13 7.5H10V13.5H6V7.5H3L8 2.5Z" }),
		]);
		const iconRefresh = () => svgIcon(13, [
			h("path", { key: "a", d: "M13.5 8a5.5 5.5 0 1 1-1.35-3.6" }),
			h("path", { key: "b", d: "M13.5 2.5v2.8h-2.8" }),
		]);
		const iconChevronRight = () => svgIcon(14, [
			h("path", { key: "p", d: "M6 3.5L10.5 8L6 12.5" }),
		]);
		const iconCheck = () => svgIcon(14, [
			h("circle", { key: "c", cx: 8, cy: 8, r: 6 }),
			h("path", { key: "p", d: "M5.5 8.2L7.2 9.9L10.7 6.3" }),
		]);
		const iconAlert = () => svgIcon(14, [
			h("circle", { key: "c", cx: 8, cy: 8, r: 6 }),
			h("line", { key: "l", x1: 8, y1: 5, x2: 8, y2: 8.4 }),
			h("circle", { key: "d", cx: 8, cy: 10.8, r: 0.6, fill: "currentColor", stroke: "none" }),
		]);
		const iconInfo = () => svgIcon(14, [
			h("circle", { key: "c", cx: 8, cy: 8, r: 6 }),
			h("line", { key: "l", x1: 8, y1: 7.4, x2: 8, y2: 11 }),
			h("circle", { key: "d", cx: 8, cy: 5.2, r: 0.6, fill: "currentColor", stroke: "none" }),
		]);

		function isTargetBundle(subject) {
			return subject?.kind === "bundle" && subject.pkg?.name === "dsh-web-search";
		}

		function isUpdateAvailable(state) {
			return state.installed !== undefined && state.latest !== undefined
				&& compareVersions(state.latest.version, state.installed) > 0;
		}

		function readSelfUpdateMarker() {
			try {
				if (typeof sessionStorage === "undefined") return null;
				const raw = sessionStorage.getItem(UPDATE_STORAGE_KEY);
				if (!raw) return null;
				const parsed = JSON.parse(raw);
				if (!parsed || typeof parsed !== "object" || typeof parsed.at !== "number") return null;
				if (Date.now() - parsed.at > UPDATE_MARKER_TTL_MS) {
					sessionStorage.removeItem(UPDATE_STORAGE_KEY);
					return null;
				}
				return parsed;
			} catch {
				return null;
			}
		}

		function writeSelfUpdateMarker(marker) {
			try {
				if (typeof sessionStorage !== "undefined") sessionStorage.setItem(UPDATE_STORAGE_KEY, JSON.stringify(marker));
			} catch {
				// 隐私模式或存储受限时不影响更新本身。
			}
		}

		function clearSelfUpdateMarker() {
			try {
				if (typeof sessionStorage !== "undefined") sessionStorage.removeItem(UPDATE_STORAGE_KEY);
			} catch {
				// ignore
			}
		}

		function removeSelfUpdateOverlay() {
			try {
				if (typeof document !== "undefined") document.getElementById(UPDATE_OVERLAY_ID)?.remove();
			} catch {
				// ignore
			}
		}

		/**
		 * 挂在 document.body 上的独立更新提示浮层：DSH 0.4 HMR 升级自身时会先
		 * removeBundle（卸载本客户端模块并触发插件页清空当前详情视图），再 installBundle。
		 * 该浮层独立于 React/HMR 生命周期，确保卸载期间进度不消失、失败且回滚失败时仍可一键重装。
		 */
		function mountSelfUpdateOverlay({ title, detail, closeLabel }) {
			if (typeof document === "undefined" || !document.body) {
				return { set() {}, close() {} };
			}
			removeSelfUpdateOverlay();
			const root = document.createElement("div");
			root.id = UPDATE_OVERLAY_ID;
			root.setAttribute("role", "status");
			root.style.cssText = [
				"position:fixed", "right:20px", "bottom:20px", "z-index:2000",
				"width:min(380px, calc(100vw - 32px))", "padding:14px 16px",
				"border-radius:var(--dsw-radius-lg, 12px)",
				"background:var(--dsw-alias-bg-layer-1, #fff)",
				"border:1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.28))",
				"box-shadow:0 8px 28px rgba(0,0,0,0.18)",
				"color:var(--dsw-alias-label-primary, #111)",
				"font-family:\"PingFang SC\",\"MiSans\",\"Microsoft YaHei\",system-ui,-apple-system,sans-serif",
				"display:flex", "flex-direction:column", "gap:8px",
			].join(";");
			const titleEl = document.createElement("div");
			titleEl.style.cssText = "font-size:13.5px;font-weight:600;line-height:20px;";
			titleEl.textContent = title;
			const detailEl = document.createElement("div");
			detailEl.style.cssText = "font-size:12.5px;line-height:18px;color:var(--dsw-alias-label-secondary, #555);word-break:break-word;";
			detailEl.textContent = detail;
			const actionsEl = document.createElement("div");
			actionsEl.style.cssText = "display:flex;justify-content:flex-end;gap:8px;margin-top:4px;";
			root.appendChild(titleEl);
			root.appendChild(detailEl);
			root.appendChild(actionsEl);
			document.body.appendChild(root);

			const makeButton = (label, primary, onClick) => {
				const btn = document.createElement("button");
				btn.type = "button";
				btn.textContent = label;
				btn.style.cssText = [
					"height:28px", "padding:0 12px", "border-radius:6px", "font-size:12.5px",
					"cursor:pointer", "font-family:inherit",
					primary
						? "border:none;background:var(--dsw-alias-state-business-primary, #3b82f6);color:#fff;"
						: "border:1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.35));background:transparent;color:var(--dsw-alias-label-primary, #111);",
				].join(";");
				btn.addEventListener("click", onClick);
				return btn;
			};

			return {
				set({ tone, nextTitle, nextDetail, action, dismissible = true }) {
					if (tone === "error") root.setAttribute("role", "alert");
					else root.setAttribute("role", "status");
					if (nextTitle !== undefined) titleEl.textContent = nextTitle;
					if (nextDetail !== undefined) detailEl.textContent = nextDetail;
					actionsEl.textContent = "";
					if (action && typeof action.onClick === "function") {
						actionsEl.appendChild(makeButton(action.label, true, action.onClick));
					}
					if (dismissible) {
						actionsEl.appendChild(makeButton(closeLabel, false, () => root.remove()));
					}
				},
				close() {
					root.remove();
				},
			};
		}

		/** 跨 plugins.detail.badge 与 plugins.detail.actions 共享的 GitHub 更新状态。 */
		function createGithubUpdateStore() {
			let state = {
				phase: "idle",
				installed: undefined,
				running: undefined,
				latest: undefined,
				error: null,
				flash: null,
				dialog: null, // null | "confirm" | "running" | "done"
				outcomeTone: "ok",
				outcomeTitle: null,
				outcomeDetail: null,
			};
			const listeners = new Set();
			let flashTimer;
			const notify = () => { for (const listener of listeners) listener(); };
			const patch = (next) => {
				state = { ...state, ...next };
				notify();
			};
			const clearFlash = () => {
				if (flashTimer !== undefined) {
					clearTimeout(flashTimer);
					flashTimer = undefined;
				}
			};
			const setFlash = (text) => {
				clearFlash();
				patch({ flash: text });
				if (text !== null) {
					flashTimer = setTimeout(() => {
						flashTimer = undefined;
						patch({ flash: null });
					}, 4000);
				}
			};
			return {
				subscribe(listener) {
					listeners.add(listener);
					return () => { listeners.delete(listener); };
				},
				getSnapshot: () => state,
				patch,
				setFlash,
				dispose() {
					clearFlash();
					listeners.clear();
				},
			};
		}

		function renderDialog({ open, onClose, title, closeLabel, footer, children }) {
			if (!open) return null;
			if (typeof Modal === "function") {
				return h(Modal, {
					open: true,
					onClose,
					title,
					closeLabel,
					className: "ws-ghu-dialog",
					footer,
				}, children);
			}
			return h("div", { className: "ws-ghu-fallback-mask", role: "dialog", "aria-modal": "true", "aria-label": title },
				h("div", { className: "ws-ghu-fallback-card" },
					h("h4", { className: "ws-ghu-fallback-title" }, title),
					children,
					h("div", { className: "ws-ghu-fallback-footer" }, footer)));
		}

		/** 标题旁的「可更新」标签，与 DSH 原生 npm 更新标签保持一致。 */
		function GithubUpdateBadge(props) {
			const state = React.useSyncExternalStore(props.store.subscribe, props.store.getSnapshot);
			if (!isTargetBundle(props.subject) || !isUpdateAvailable(state)) return null;
			const label = props.t("updateBadgeAvailable");
			return typeof Tag === "function"
				? h(Tag, { tone: "info" }, label)
				: h("span", { className: "ws-ghu-tag" }, label);
		}

		/** 插件详情页顶部的 GitHub 更新按钮与原生风格更新弹窗。 */
		function GithubUpdateActions(props) {
			const t = props.t;
			const store = props.store;
			ensureStyles();
			const target = isTargetBundle(props.subject);
			const state = React.useSyncExternalStore(store.subscribe, store.getSnapshot);

			const check = React.useCallback(async (isCancelled = () => false, manual = false) => {
				if (!target) return;
				store.setFlash(null);
				store.patch({ phase: "checking", error: null });
				let latest;
				try {
					if (typeof fetch !== "function") throw new Error("fetch unavailable");
					const url = manual ? "/web-search/github-update?force=1" : "/web-search/github-update";
					const response = await fetch(url, { headers: { accept: "application/json" } });
					let value;
					try { value = await response.json(); } catch { value = undefined; }
					if (!response.ok) {
						const serverError = typeof value?.error === "string" && value.error.trim() !== "" ? value.error.trim() : null;
						throw Object.assign(new Error(serverError ?? ("HTTP " + response.status)), { userMessage: serverError });
					}
					if (!value || typeof value.version !== "string" || typeof value.spec !== "string" || typeof value.commit !== "string") throw new Error("invalid response");
					latest = value;
				} catch (error) {
					if (isCancelled()) return;
					props.log?.("github update check failed", error);
					const message = typeof error?.userMessage === "string" ? error.userMessage.slice(0, 300) : t("updateUnavailable");
					store.patch({ phase: "ready", error: message });
					return;
				}
				if (isCancelled()) return;
				const nextInstalled = typeof latest.installed === "string" ? latest.installed : props.subject?.pkg?.version;
				const nextRunning = typeof latest.running === "string" ? latest.running : undefined;
				store.patch({ phase: "ready", installed: nextInstalled, running: nextRunning, latest, error: null });
				if (manual) {
					const newer = nextInstalled !== undefined && compareVersions(latest.version, nextInstalled) > 0;
					// 磁盘已装到最新、但运行中的宿主还是旧版本时，提示重启而不是「已是最新」。
					const restartPending = !newer && nextInstalled !== undefined && nextRunning !== undefined
						&& compareVersions(nextInstalled, nextRunning) > 0;
					if (!newer && !restartPending) store.setFlash(t("upToDate"));
				}
			}, [props, store, t, target]);

			React.useEffect(() => {
				if (!target) return undefined;
				const current = store.getSnapshot();
				if (current.phase !== "idle") return undefined;
				let cancelled = false;
				void check(() => cancelled);
				return () => { cancelled = true; };
			}, [target]);

			if (!target) return null;
			const installed = state.installed ?? props.subject?.pkg?.version;
			const latest = state.latest;
			const available = installed !== undefined && latest !== undefined && compareVersions(latest.version, installed) > 0;
			const running = state.running;
			const staleRunning = installed !== undefined && running !== undefined && compareVersions(installed, running) > 0;
			const checking = state.phase === "checking";
			const updating = state.dialog === "running";
			const busy = checking || updating;

			const runUpdate = async () => {
				if (!available || updating || typeof props.applyUpdate !== "function") return;
				const verTag = formatVersion(latest.version) ?? latest.version;
				store.patch({ dialog: "running", error: null, outcomeTitle: null, outcomeDetail: null });
				// 记录自更新标记并挂出独立浮层：DSH 0.4 HMR 会先 removeBundle（卸载本模块并清空详情页），
				// 再 installBundle；标记用于新版挂载后自动导航回插件页，浮层用于在卸载间隙保持可见与兜底重装。
				writeSelfUpdateMarker({ phase: "running", from: installed, to: latest.version, spec: latest.spec, at: Date.now() });
				const overlay = mountSelfUpdateOverlay({
					title: t("updateOverlayTitle"),
					detail: t("updateOverlayRunning").replace("{version}", verTag),
					closeLabel: t("updateClose"),
				});
				try {
					const answer = await props.applyUpdate(latest.version, latest.spec);
					if (!answer || answer.ok !== true) throw new Error(answer?.error?.message ?? "update failed");
					// updateBundle 返回 { from, to, step, result, restore? }，application 在 result 里。
					const value = answer.value;
					const application = value?.result?.application ?? value?.application;
					if (application === "failed" || application === "cancelled" || application === undefined) {
						const failure = value?.result?.error;
						const restoreApp = value?.restore?.application;
						const restoreFailed = value?.step === "install" && value?.restore !== undefined
							&& restoreApp !== "applied" && restoreApp !== "restart-required";
						throw Object.assign(
							new Error(failure?.diagnostic ?? failure?.code ?? "update did not apply"),
							{ restoreFailed },
						);
					}
					const titleText = (application === "restart-required" ? t("updateRestartTitle") : t("updateAppliedTitle")).replace("{version}", verTag);
					const detailText = application === "applied"
						? t("updateApplied")
						: application === "restart-required"
							? t("updateRestartRequired")
							: t("updateInstalled");
					writeSelfUpdateMarker({
						phase: "done",
						to: latest.version,
						application,
						flash: application === "restart-required" ? `${verTag} · ${detailText}` : titleText,
						at: Date.now(),
					});
					overlay.set({ tone: application === "restart-required" ? "warn" : "ok", nextTitle: titleText, nextDetail: detailText });
					if (application === "applied") setTimeout(() => overlay.close(), 3000);
					// 立即尝试恢复详情页焦点；若旧模块已被 HMR 卸载，新版挂载时也会读 marker 补做一次。
					try { props.openBundle?.(); } catch { /* ignore */ }
					store.patch({
						phase: "ready",
						installed: latest.version,
						dialog: "done",
						outcomeTone: application === "restart-required" ? "warn" : "ok",
						outcomeTitle: titleText,
						outcomeDetail: detailText,
					});
				} catch (error) {
					clearSelfUpdateMarker();
					props.log?.("pluginManager.update failed", error);
					// 显示宿主返回的具体原因，便于区分锁冲突、网络失败与规格拒绝。
					const detail = typeof error?.message === "string" ? error.message.trim() : "";
					const baseDetail = detail === "" ? t("updateFailed") : detail.slice(0, 300);
					const restoreFailed = error?.restoreFailed === true;
					const overlayDetail = restoreFailed ? `${t("updateOverlayRestoreFailed")}（${baseDetail}）` : baseDetail;
					overlay.set({
						tone: "error",
						nextTitle: t("updateFailed"),
						nextDetail: overlayDetail,
						...(restoreFailed && typeof props.reinstall === "function" ? {
							action: {
								label: t("updateOverlayReinstall").replace("{version}", verTag),
								onClick: () => {
									overlay.set({
										tone: "busy",
										nextTitle: t("updateOverlayTitle"),
										nextDetail: t("updateOverlayRunning").replace("{version}", verTag),
										dismissible: false,
									});
									void Promise.resolve(props.reinstall(latest.spec)).then((res) => {
										const app = res?.value?.application;
										if (res?.ok === true && (app === "applied" || app === "restart-required")) {
											writeSelfUpdateMarker({ phase: "done", to: latest.version, application: app, at: Date.now() });
											overlay.set({
												tone: app === "restart-required" ? "warn" : "ok",
												nextTitle: (app === "restart-required" ? t("updateRestartTitle") : t("updateAppliedTitle")).replace("{version}", verTag),
												nextDetail: app === "applied" ? t("updateApplied") : t("updateRestartRequired"),
											});
											if (app === "applied") setTimeout(() => overlay.close(), 3000);
											try { props.openBundle?.(); } catch { /* ignore */ }
										} else {
											const errMsg = res?.value?.error?.diagnostic ?? res?.error?.message ?? t("updateFailed");
											overlay.set({ tone: "error", nextTitle: t("updateFailed"), nextDetail: String(errMsg).slice(0, 300) });
										}
									}).catch((err) => {
										overlay.set({ tone: "error", nextTitle: t("updateFailed"), nextDetail: String(err?.message ?? t("updateFailed")).slice(0, 300) });
									});
								},
							},
						} : {}),
					});
					store.patch({
						phase: "ready",
						dialog: "done",
						outcomeTone: "error",
						outcomeTitle: t("updateFailed"),
						outcomeDetail: baseDetail,
					});
				}
			};

			const closeDialog = () => {
				if (!updating) store.patch({ dialog: null });
			};

			const repoName = typeof latest?.repository === "string" && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(latest.repository)
				? latest.repository : "Luca4Don3/dsh-web-search";
			const repoUrl = `https://github.com/${repoName}`;
			const commitHref = typeof latest?.commitUrl === "string" && /^https:\/\//.test(latest.commitUrl)
				? latest.commitUrl : (latest ? `${repoUrl}/commit/${latest.commit}` : repoUrl);
			const installedTag = formatVersion(installed) ?? t("updateUnknown");
			const latestTag = formatVersion(latest?.version) ?? "";
			const commitTime = formatCommitTime(latest?.publishedAt, t);
			const checkedTime = formatClockTime(latest?.checkedAt);

			const dialogBody = latest === undefined ? null
				: state.dialog === "confirm"
					? h("div", { className: "ws-ghu-body", "data-plugin-update": "confirm" },
						h("div", { className: "ws-ghu-versions" },
							h("span", { className: "ws-ghu-ver ws-ghu-mono", "data-old": "" }, installedTag),
							iconChevronRight(),
							h("span", { className: "ws-ghu-ver ws-ghu-mono" }, latestTag)),
						h("dl", { className: "ws-ghu-facts" },
							h("div", { className: "ws-ghu-fact" },
								h("dt", null, t("updateSource")),
								h("dd", null,
									h("a", {
										className: "ws-ghu-link ws-ghu-mono",
										href: repoUrl,
										target: "_blank",
										rel: "noreferrer noopener",
										title: t("updateRepoLink"),
									}, `github.com/${repoName}`, iconExternal()),
									h("a", {
										className: "ws-ghu-commit-chip ws-ghu-mono",
										href: commitHref,
										target: "_blank",
										rel: "noreferrer noopener",
										title: t("updateCommitLink"),
									}, iconGitCommit(), latest.commit.slice(0, 7)),
									commitTime === null ? null : h("span", { className: "ws-ghu-time", title: commitTime.title }, commitTime.label))),
							typeof latest.commitMessage === "string" && latest.commitMessage.trim() !== ""
								? h("div", { className: "ws-ghu-fact" },
									h("dt", null, t("latestCommit")),
									h("dd", null, h("span", { className: "ws-ghu-commit-msg", title: latest.commitMessage }, latest.commitMessage)))
								: null),
						h("p", { className: "ws-ghu-text" },
							t("updateConfirmHint").replace("{from}", installedTag).replace("{to}", latestTag)))
					: state.dialog === "running"
						? h("div", { className: "ws-ghu-body", "data-plugin-update": "running" },
							h("div", { className: "ws-ghu-outcome", "data-tone": "busy", role: "status" },
								h("span", { className: "ws-ghu-outcome-icon" },
									typeof StateDot === "function"
										? h(StateDot, { state: "ongoing", size: 14 })
										: h("span", { className: "ws-ghu-spinner", "aria-hidden": true })),
								h("span", { className: "ws-ghu-outcome-text" },
									h("span", { className: "ws-ghu-outcome-title" }, t("updating")),
									h("span", { className: "ws-ghu-outcome-detail" }, t("updateBusyHint").replace("{version}", latestTag)))))
						: h("div", { className: "ws-ghu-body", "data-plugin-update": "done" },
							h("div", {
								className: "ws-ghu-outcome",
								"data-tone": state.outcomeTone,
								role: state.outcomeTone === "error" ? "alert" : "status",
							},
								h("span", { className: "ws-ghu-outcome-icon" },
									state.outcomeTone === "error" ? iconAlert() : state.outcomeTone === "warn" ? iconInfo() : iconCheck()),
								h("span", { className: "ws-ghu-outcome-text" },
									h("span", { className: "ws-ghu-outcome-title" }, state.outcomeTitle),
									h("span", { className: "ws-ghu-outcome-detail" }, state.outcomeDetail))));

			const dialogFooter = state.dialog === "confirm"
				? [
					h(Button, { key: "cancel", variant: "outline", onClick: closeDialog }, t("cancel")),
					h(Button, { key: "confirm", variant: "primary", onClick: () => void runUpdate() }, t("confirmUpdate")),
				]
				: state.dialog === "running"
					? h(Button, { variant: "outline", disabled: true }, t("updating"))
					: state.outcomeTone === "error" && available
						? [
							h(Button, { key: "close", variant: "outline", onClick: closeDialog }, t("updateClose")),
							h(Button, { key: "retry", variant: "primary", onClick: () => void runUpdate() }, t("updateRetry")),
						]
						: h(Button, { variant: "primary", onClick: closeDialog }, t("updateFinish"));

			const restartPendingNote = !available && staleRunning
				? t("updateRestartPending")
					.replace("{installed}", formatVersion(installed) ?? String(installed))
					.replace("{running}", formatVersion(running) ?? String(running))
				: null;
			const statusNote = state.error !== null && state.dialog === null
				? h("span", { className: "ws-ghu-note", "data-tone": "error", role: "alert", title: state.error },
					iconAlert(),
					h("span", { className: "ws-ghu-note-text" }, state.error))
				: restartPendingNote !== null
					? h("span", { className: "ws-ghu-note", "data-tone": "warn", role: "status" },
						iconInfo(),
						h("span", { className: "ws-ghu-note-text" }, restartPendingNote))
				: state.flash !== null
					? h("span", { className: "ws-ghu-note", "data-tone": "ok", role: "status" },
						iconCheck(),
						h("span", { className: "ws-ghu-note-text" }, state.flash))
					: null;

			return h(React.Fragment, null,
				available
					? h(Button, {
						variant: "primary",
						size: "md",
						className: "ws-ghu-action",
						icon: iconArrowUp(),
						disabled: busy,
						onClick: () => store.patch({ dialog: "confirm", error: null }),
					}, t("updateNow").replace("{version}", latest.version))
					: null,
				h(Button, {
					variant: "outline",
					size: "md",
					className: "ws-ghu-action",
					icon: checking ? h("span", { className: "ws-ghu-spinner", "aria-hidden": true }) : iconRefresh(),
					disabled: busy,
					title: checkedTime !== null ? formatText(t("updateCheckedAt"), checkedTime) : undefined,
					onClick: () => void check(undefined, true),
				}, checking ? t("checkingUpdate") : t("checkUpdate")),
				statusNote,
				renderDialog({
					open: state.dialog !== null && latest !== undefined,
					onClose: closeDialog,
					title: t("updateTitle"),
					closeLabel: t("updateClose"),
					footer: dialogFooter,
					children: dialogBody,
				}));
		}

		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, { zh, en }), "web-search: dictionaries");
			ctx.effect(ensureStyles, "web-search: styles");
			const form = () => ctx.configForms.get(ENTRY);
			ctx.slots.inject("plugins.bundle.config", () => ctx.slots.register({
				name: "plugins.bundle.config",
				key: "dsh-web-search",
				locale: NS,
				inject: () => ({
					// 远端 describe 的入参是 ref 数组，返回值按 ref 建键。
					describe: async () => {
						const credentials = ctx.remote.credentials;
						if (credentials === undefined) return undefined;
						const response = await credentials.describe([REF]);
						return normalizeCredential(response, REF);
					},
					set: (value) => ctx.remote.credentials.set(REF, value),
					unset: () => typeof ctx.remote.credentials.unset === "function" ? ctx.remote.credentials.unset(REF) : Promise.reject(new Error("unset unavailable")),
					allowBillable: () => form().getSnapshot().value?.allowBillable === true,
					setAllowBillable: (value) => form().set("allowBillable", value),
					debugTiming: () => form().getSnapshot().value?.debugTiming === true,
					setDebugTiming: (value) => form().set("debugTiming", value),
					// 额度快照由宿主只读路由提供；拿不到（例如 Electron 的 file:// 页面）就返回 undefined。
					budget: async () => {
						if (typeof fetch !== "function") return undefined;
						let response;
						try { response = await fetch("/web-search/exa-budget", { headers: { accept: "application/json" } }); } catch { return undefined; }
						if (!response.ok) return undefined;
						let value;
						try { value = await response.json(); } catch { return undefined; }
						if (!value || typeof value !== "object") return undefined;
						const { limitUsd, spentUsd, remainingUsd } = value;
						if (![limitUsd, spentUsd, remainingUsd].every((n) => typeof n === "number" && Number.isFinite(n))) return undefined;
						return {
							limitUsd,
							spentUsd,
							remainingUsd,
							...(typeof value.dailyLimitUsd === "number" ? { dailyLimitUsd: value.dailyLimitUsd } : {}),
							...(typeof value.spentTodayUsd === "number" ? { spentTodayUsd: value.spentTodayUsd } : {}),
						};
					},
					// 清除冷却同样只走宿主路由；拿不到就返回 undefined，面板据此报「失败」。
					clearCooldowns: async () => {
						if (typeof fetch !== "function") return undefined;
						let response;
						try { response = await fetch("/web-search/clear-cooldown", { method: "POST", headers: { accept: "application/json" } }); } catch { return undefined; }
						if (!response.ok) return undefined;
						let value;
						try { value = await response.json(); } catch { return undefined; }
						return typeof value?.cleared === "number" ? value.cleared : undefined;
					},
					log: (label, error) => console.error("[dsh-web-search]", label, error),
				}),
			}, ExaPanel));
			// 插件详情页顶部的 GitHub 更新按钮与标题徽标；参考 DSH 原生 npm 更新样式，
			// remote.pluginManager 仅在支持热更新的新宿主提供，通过子级 ctx.inject 按需挂载，
			// 避免缺少该服务的旧宿主把整个客户端插件（含 ExaPanel）卡在 PENDING 状态。
			ctx.inject(["remote.pluginManager"], (pmCtx) => {
				const updateStore = createGithubUpdateStore();
				pmCtx.effect(() => () => updateStore.dispose(), "web-search: github-update store");
				const openBundle = () => {
					try {
						const nav = typeof ctx.get === "function" ? ctx.get("pluginNavigation") : undefined;
						if (typeof nav?.openBundle === "function") nav.openBundle("dsh-web-search");
					} catch {
						// 旧版宿主没有 pluginNavigation 服务时安静跳过。
					}
				};
				const applyUpdate = async (version, spec) => {
					const manager = pmCtx.remote.pluginManager;
					if (manager === undefined || typeof manager.updateBundle !== "function") throw new Error("pluginManager unavailable");
					return await manager.updateBundle("dsh-web-search", version, { spec });
				};
				const reinstall = async (spec) => {
					const manager = pmCtx.remote.pluginManager;
					if (manager === undefined || typeof manager.installBundle !== "function") throw new Error("pluginManager unavailable");
					return await manager.installBundle(spec, { enabled: true });
				};
				// 若新版刚经 HMR 重装上线，自动把插件管理器切回 dsh-web-search 详情页，
				// 修复 DSH 0.4 中 removeBundle 触发 followRemovedPackages 清空选中视图的问题。
				const pendingMarker = readSelfUpdateMarker();
				if (pendingMarker !== null) {
					clearSelfUpdateMarker();
					removeSelfUpdateOverlay();
					if (typeof pendingMarker.flash === "string" && pendingMarker.flash.trim() !== "") {
						updateStore.setFlash(pendingMarker.flash);
					} else if (typeof pendingMarker.to === "string") {
						const verTag = formatVersion(pendingMarker.to) ?? pendingMarker.to;
						updateStore.setFlash(pendingMarker.application === "restart-required"
							? `${verTag} · ${zh.updateRestartRequired}`
							: zh.updateAppliedTitle.replace("{version}", verTag));
					}
					// 等插件列表完成本次 refresh 后再切回详情页，避免被同一轮的刷新覆盖。
					const restoreTimer = setTimeout(openBundle, 120);
					pmCtx.effect(() => () => clearTimeout(restoreTimer), "web-search: restore detail view");
				}
				pmCtx.effect(() => pmCtx.slots.inject("plugins.detail.badge", () => pmCtx.slots.register({
					name: "plugins.detail.badge",
					id: "web-search-github-update-badge",
					order: 10,
					locale: NS,
					inject: () => ({ store: updateStore }),
				}, GithubUpdateBadge)), "web-search: github-update badge");
				pmCtx.effect(() => pmCtx.slots.inject("plugins.detail.actions", () => pmCtx.slots.register({
					name: "plugins.detail.actions",
					id: "web-search-github-update-actions",
					order: 10,
					locale: NS,
					inject: () => ({
						store: updateStore,
						applyUpdate,
						reinstall,
						openBundle,
						log: (label, error) => console.error("[dsh-web-search]", label, error),
					}),
				}, GithubUpdateActions)), "web-search: github-update actions");
			});
		}

		exports.apply = apply;
		// Cordis 按服务名声明依赖：remote.<命名空间> 必须逐个写出，
		// 只声明 remote 只得到外层服务，取子服务会被拒绝。
		exports.inject = ["remote", "remote.credentials", "slots", "locale", "configForms"];
		exports.NS = NS;
		return module.exports;
	},
});
