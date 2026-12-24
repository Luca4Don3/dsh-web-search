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
		const primitives = require("@deepseek-ai/dsh-client-ui-primitives");
		const h = React.createElement;
		const NS = "dsh-web-search.settings";
		const REF = "EXA_API_KEY";
		const ENTRY = "web-search";
		const STYLE_ID = "dsh-web-search-panel-style";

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
			updateTab: "GitHub 更新",
			updateTitle: "GitHub 版本",
			updateDesc: "从 GitHub main 检查版本并由 DSH 插件管理器安全热更新。",
			updateBadgeLatest: "已是最新",
			updateBadgeAvailable: "有新版本",
			updateBadgeChecking: "检查中",
			updateBadgeUpdating: "更新中",
			updateBadgeFailed: "检查失败",
			currentVersion: "当前安装",
			latestVersion: "GitHub main 最新",
			updateSynced: "当前安装 · 已与 GitHub main 同步",
			updateCheckingHint: "正在读取 GitHub main 最新提交…",
			latestCommit: "最新提交",
			checkUpdate: "检查更新",
			checkingUpdate: "检查中…",
			updateNow: "立即更新",
			upToDate: "已是最新版本",
			updateAvailable: "GitHub main 有更新的版本。",
			updateUnavailable: "无法连接宿主检查更新。",
			updateFailed: "更新失败。",
			updateUnknown: "未知",
			updateHint: "DSH 插件管理器将从 GitHub main 替换当前安装副本并短暂重载插件；客户端界面变化可能需要刷新页面。",
			updateHandedOff: "已交给插件管理器，请在弹窗中确认。",
			updateConfirmTitle: (version) => `确认更新到 ${version}？`,
			confirmUpdate: "确认更新",
			cancel: "取消",
			updating: "更新中…",
			updateBusyHint: "正在热更新，请稍候…",
			updateConfirm: (version) => `确认更新到 ${version}？更新会短暂停止并重新加载插件。`,
			updateApplied: "更新已安装并热重载。",
			updateRestartRequired: "更新已安装；重启 DSH 后生效。",
			updateInstalled: "更新已安装。",
			updateCheckedAt: (time) => `上次检查 ${time}`,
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
			updateTab: "GitHub update",
			updateTitle: "GitHub version",
			updateDesc: "Checks GitHub main and hot-reloads through the DSH plugin manager.",
			updateBadgeLatest: "Up to date",
			updateBadgeAvailable: "Update available",
			updateBadgeChecking: "Checking",
			updateBadgeUpdating: "Updating",
			updateBadgeFailed: "Check failed",
			currentVersion: "Installed",
			latestVersion: "Latest on main",
			updateSynced: "Installed · Synced with GitHub main",
			updateCheckingHint: "Checking latest commit on GitHub main…",
			latestCommit: "Latest commit",
			checkUpdate: "Check for updates",
			checkingUpdate: "Checking…",
			updateNow: "Update now",
			upToDate: "Already up to date",
			updateAvailable: "A newer version is available on GitHub main.",
			updateUnavailable: "Cannot reach the host to check GitHub.",
			updateFailed: "Update failed.",
			updateUnknown: "Unknown",
			updateHint: "The DSH plugin manager will replace the installed copy from GitHub main and briefly reload the plugin. Client UI changes may require a page refresh.",
			updateHandedOff: "Handed to the plugin manager; confirm in the dialog.",
			updateConfirmTitle: (version) => `Update to ${version}?`,
			confirmUpdate: "Confirm update",
			cancel: "Cancel",
			updating: "Updating…",
			updateBusyHint: "Installing update…",
			updateConfirm: (version) => `Update to ${version}? The plugin will briefly stop and reload.`,
			updateApplied: "Update installed and hot-reloaded.",
			updateRestartRequired: "Update installed; restart DSH to use it.",
			updateInstalled: "Update installed.",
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
.ws-ghu-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.ws-ghu-title-group { display: flex; align-items: center; gap: 8px; min-width: 0; }
.ws-ghu-badge {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	height: 20px;
	padding: 0 8px;
	border-radius: 999px;
	font-size: 11px;
	font-weight: 500;
	line-height: 1;
	white-space: nowrap;
	background: var(--dsw-alias-bg-layer-3, rgba(127, 127, 127, 0.12));
	color: var(--dsw-alias-label-secondary);
}
.ws-ghu-badge-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex-shrink: 0; }
.ws-ghu-spinner {
	width: 10px;
	height: 10px;
	border-radius: 50%;
	border: 1.5px solid currentColor;
	border-top-color: transparent;
	flex-shrink: 0;
	animation: ws-ghu-spin 0.8s linear infinite;
}
.ws-ghu-badge[data-state="ok"] {
	color: var(--dsw-alias-state-success-primary, var(--dsw-static-green-500, #16a34a));
	background: rgba(22, 163, 74, 0.12);
	background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #16a34a) 12%, transparent);
}
.ws-ghu-badge[data-state="available"] {
	color: var(--dsw-alias-state-business-primary, var(--dsw-static-blue-500, #3b82f6));
	background: rgba(59, 130, 246, 0.12);
	background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 13%, transparent);
}
.ws-ghu-badge[data-state="busy"] {
	color: var(--dsw-alias-label-secondary);
	background: var(--dsw-alias-bg-layer-3, rgba(127, 127, 127, 0.12));
}
.ws-ghu-badge[data-state="error"] {
	color: var(--dsw-alias-state-error-primary, var(--dsw-alias-label-error, #dc2626));
	background: rgba(220, 38, 38, 0.10);
	background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #dc2626) 11%, transparent);
}
.ws-ghu-repo {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	font-size: 12px;
	line-height: 1.4;
	color: var(--dsw-alias-label-tertiary);
	text-decoration: none;
	transition: color 0.15s ease;
}
.ws-ghu-repo:hover { color: var(--dsw-alias-label-primary); }
.ws-section[data-section="github-update"] .ws-panel {
	border: 0.5px solid var(--dsw-alias-border-l2);
	padding: 0 16px;
}
.ws-ghu-hero {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 12px 16px;
	flex-wrap: wrap;
	padding: 14px 0;
}
.ws-ghu-versions { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.ws-ghu-ver-line { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.ws-ghu-mono {
	font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
	font-variant-numeric: tabular-nums;
}
.ws-ghu-ver-current { font-size: 18px; font-weight: 600; line-height: 1.25; color: var(--dsw-alias-label-primary); letter-spacing: -0.01em; }
.ws-ghu-ver-old { font-size: 14px; font-weight: 500; line-height: 1.3; color: var(--dsw-alias-label-tertiary); }
.ws-ghu-ver-arrow { display: inline-flex; align-items: center; align-self: center; color: var(--dsw-alias-state-business-primary, var(--dsw-static-blue-500, #3b82f6)); }
.ws-ghu-ver-new { font-size: 18px; font-weight: 600; line-height: 1.25; color: var(--dsw-alias-state-business-primary, var(--dsw-static-blue-500, #3b82f6)); letter-spacing: -0.01em; }
.ws-ghu-ver-sub { font-size: 12px; line-height: 1.45; color: var(--dsw-alias-label-tertiary); }
.ws-ghu-meta-col { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; flex-shrink: 0; }
.ws-ghu-commit-chip {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	height: 24px;
	padding: 0 8px;
	border-radius: var(--dsw-radius-sm, 6px);
	border: 0.5px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2));
	background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-3, transparent));
	color: var(--dsw-alias-label-secondary);
	font-size: 12px;
	line-height: 1;
	text-decoration: none;
	transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}
.ws-ghu-commit-chip:hover {
	background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.1));
	color: var(--dsw-alias-label-primary);
	border-color: var(--dsw-alias-border-l4, var(--dsw-alias-border-l3));
}
.ws-ghu-time { font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
.ws-ghu-commit-row {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 10px 0;
	border-top: 0.5px solid var(--dsw-alias-border-l2);
	min-width: 0;
}
.ws-ghu-commit-label { font-size: 12px; font-weight: 500; line-height: 1.4; color: var(--dsw-alias-label-tertiary); flex-shrink: 0; }
.ws-ghu-commit-msg {
	font-size: 12px;
	line-height: 1.45;
	color: var(--dsw-alias-label-secondary);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	min-width: 0;
	flex: 1;
}
.ws-ghu-confirm {
	margin: 2px 0 14px;
	padding: 12px 14px;
	border-radius: var(--dsw-radius-sm, 6px);
	border: 0.5px solid rgba(59, 130, 246, 0.28);
	border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 28%, var(--dsw-alias-border-l2));
	background: rgba(59, 130, 246, 0.06);
	background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 6%, var(--dsw-alias-bg-layer-2, transparent));
	display: flex;
	flex-direction: column;
	gap: 6px;
}
.ws-ghu-confirm-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ws-ghu-confirm-title { margin: 0; font-size: 13px; font-weight: 500; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.ws-ghu-confirm-desc { margin: 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.ws-ghu-confirm-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 6px; }
.ws-ghu-banner {
	display: flex;
	align-items: flex-start;
	gap: 8px;
	margin: 2px 0 14px;
	padding: 10px 12px;
	border-radius: var(--dsw-radius-sm, 6px);
	font-size: 12px;
	line-height: 1.5;
	word-break: break-word;
}
.ws-ghu-banner-icon { flex-shrink: 0; margin-top: 2px; display: inline-flex; }
.ws-ghu-banner[data-tone="ok"] {
	color: var(--dsw-alias-state-success-primary, var(--dsw-static-green-500, #16a34a));
	background: rgba(22, 163, 74, 0.10);
	background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #16a34a) 10%, transparent);
}
.ws-ghu-banner[data-tone="warn"] {
	color: var(--dsw-alias-state-warn-label, var(--dsw-static-yellow-500, #d97706));
	background: rgba(217, 119, 6, 0.10);
	background: color-mix(in srgb, var(--dsw-alias-state-warn-label, #d97706) 10%, transparent);
}
.ws-ghu-banner[data-tone="error"] {
	color: var(--dsw-alias-state-error-primary, var(--dsw-alias-label-error, #dc2626));
	background: rgba(220, 38, 38, 0.09);
	background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #dc2626) 9%, transparent);
}
.ws-ghu-foot-meta {
	margin-left: auto;
	display: inline-flex;
	align-items: center;
	gap: 5px;
	font-size: 12px;
	line-height: 1.5;
	color: var(--dsw-alias-label-tertiary);
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}
.ws-ghu-foot-meta[data-tone="ok"] { color: var(--dsw-alias-state-success-primary, var(--dsw-static-green-500, #16a34a)); }
.ws-ghu-skeleton {
	height: 20px;
	width: 96px;
	border-radius: var(--dsw-radius-sm, 6px);
	background: var(--dsw-alias-bg-layer-3, rgba(127, 127, 127, 0.14));
	animation: ws-ghu-pulse 1.4s ease-in-out infinite;
}
.ws-ghu-skeleton-sm { height: 22px; width: 76px; }
@keyframes ws-ghu-spin { to { transform: rotate(360deg); } }
@keyframes ws-ghu-pulse { 0%, 100% { opacity: 0.5; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
	.ws-ghu-spinner, .ws-ghu-skeleton { animation: none; }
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
		const iconArrowRight = () => svgIcon(14, [
			h("line", { key: "l", x1: 2.5, y1: 8, x2: 13, y2: 8 }),
			h("path", { key: "p", d: "M9.2 4.2L13.2 8l-4 3.8" }),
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

		/** dsh-web-search 详情页的 GitHub 更新区域；只在该 bundle 的页面渲染。 */
		function GithubUpdateSection(props) {
			const t = props.t;
			ensureStyles();
			const target = props.subject?.kind === "bundle" && props.subject.pkg?.name === "dsh-web-search";
			const [state, setState] = React.useState({
				phase: "loading",
				installed: undefined,
				latest: undefined,
				error: null,
				note: null,
				noteTone: "ok",
				confirming: false,
			});
			const patch = (next) => setState((current) => ({ ...current, ...next }));
			const [flash, setFlash] = React.useState(null);
			React.useEffect(() => {
				if (flash === null) return undefined;
				const timer = setTimeout(() => setFlash(null), 4000);
				return () => clearTimeout(timer);
			}, [flash]);

			const check = React.useCallback(async (isCancelled = () => false, manual = false) => {
				if (!target) return;
				patch({ phase: "checking", error: null, note: null, confirming: false });
				setFlash(null);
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
					patch({ phase: "ready", error: message });
					return;
				}
				if (isCancelled()) return;
				const nextInstalled = typeof latest.installed === "string" ? latest.installed : undefined;
				patch({ phase: "ready", installed: nextInstalled, latest, error: null });
				if (manual) {
					const newer = nextInstalled !== undefined && compareVersions(latest.version, nextInstalled) > 0;
					if (!newer) setFlash(t("upToDate"));
				}
			}, [props, t, target]);

			React.useEffect(() => {
				if (!target) return undefined;
				let cancelled = false;
				void check(() => cancelled);
				return () => { cancelled = true; };
			}, [target]);

			if (!target) return null;
			const installed = state.installed;
			const latest = state.latest;
			const available = installed !== undefined && latest !== undefined && compareVersions(latest.version, installed) > 0;
			const upToDate = state.phase === "ready" && state.error === null && installed !== undefined && latest !== undefined && !available;
			const busy = state.phase === "loading" || state.phase === "checking" || state.phase === "updating";
			const update = async () => {
				if (!available || state.confirming !== true || typeof props.applyUpdate !== "function") return;
				patch({ phase: "updating", error: null, note: null });
				try {
					const answer = await props.applyUpdate(latest.version, latest.spec);
					if (!answer || answer.ok !== true) throw new Error(answer?.error?.message ?? "update failed");
					// updateBundle 返回 { from, to, step, result }，application 在 result 里。
					const value = answer.value;
					const application = value?.result?.application ?? value?.application;
					if (application === "failed" || application === "cancelled" || application === undefined) {
						const failure = value?.result?.error;
						throw new Error(failure?.diagnostic ?? failure?.code ?? "update did not apply");
					}
					patch({
						phase: "ready",
						confirming: false,
						// 已安装目标版本后不再显示「立即更新」，即使页面还没重新挂载。
						installed: latest.version,
						noteTone: application === "restart-required" ? "warn" : "ok",
						note: application === "applied"
							? t("updateApplied")
							: application === "restart-required"
								? t("updateRestartRequired")
								: t("updateInstalled"),
					});
				} catch (error) {
					props.log?.("pluginManager.update failed", error);
					// 显示宿主返回的具体原因，便于区分锁冲突、网络失败与规格拒绝。
					const detail = typeof error?.message === "string" ? error.message.trim() : "";
					patch({ phase: "ready", confirming: false, error: `${t("updateFailed")}${detail === "" ? "" : " " + detail}`.slice(0, 300) });
				}
			};

			const repoName = typeof latest?.repository === "string" && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(latest.repository)
				? latest.repository : "Luca4Don3/dsh-web-search";
			const repoUrl = `https://github.com/${repoName}`;
			const commitHref = typeof latest?.commitUrl === "string" && /^https:\/\//.test(latest.commitUrl)
				? latest.commitUrl : (latest ? `${repoUrl}/commit/${latest.commit}` : repoUrl);
			const badge = state.phase === "updating" ? { state: "busy", spin: true, label: t("updateBadgeUpdating") }
				: state.phase === "loading" || state.phase === "checking" ? { state: "busy", spin: true, label: t("updateBadgeChecking") }
					: state.error !== null && latest === undefined ? { state: "error", spin: false, label: t("updateBadgeFailed") }
						: available ? { state: "available", spin: false, label: t("updateBadgeAvailable") }
							: upToDate ? { state: "ok", spin: false, label: t("updateBadgeLatest") }
								: null;

			const installedTag = formatVersion(installed);
			const latestTag = formatVersion(latest?.version);
			const commitTime = formatCommitTime(latest?.publishedAt, t);
			const checkedTime = formatClockTime(latest?.checkedAt);

			const versionBlock = state.phase === "loading" && installedTag === null
				? h("div", { className: "ws-ghu-versions" },
					h("div", { className: "ws-ghu-skeleton", "aria-hidden": true }),
					h("span", { className: "ws-ghu-ver-sub" }, t("updateCheckingHint")))
				: available
					? h("div", { className: "ws-ghu-versions" },
						h("div", { className: "ws-ghu-ver-line" },
							h("span", { className: "ws-ghu-mono ws-ghu-ver-old" }, installedTag),
							h("span", { className: "ws-ghu-ver-arrow" }, iconArrowRight()),
							h("span", { className: "ws-ghu-mono ws-ghu-ver-new" }, latestTag)),
						h("span", { className: "ws-ghu-ver-sub" }, `${t("currentVersion")} → ${t("latestVersion")}`))
					: h("div", { className: "ws-ghu-versions" },
						h("div", { className: "ws-ghu-ver-line" },
							h("span", { className: "ws-ghu-mono ws-ghu-ver-current" }, installedTag ?? t("updateUnknown"))),
						h("span", { className: "ws-ghu-ver-sub" },
							busy ? t("updateCheckingHint")
								: upToDate ? t("updateSynced") : t("currentVersion")));

			const metaCol = state.phase === "loading" && latest === undefined
				? h("div", { className: "ws-ghu-meta-col" },
					h("div", { className: "ws-ghu-skeleton ws-ghu-skeleton-sm", "aria-hidden": true }))
				: latest === undefined ? null
					: h("div", { className: "ws-ghu-meta-col" },
						h("a", {
							className: "ws-ghu-commit-chip ws-ghu-mono",
							href: commitHref,
							target: "_blank",
							rel: "noreferrer noopener",
							title: t("updateCommitLink"),
						}, iconGitCommit(), latest.commit.slice(0, 7), iconExternal()),
						commitTime === null ? null : h("span", { className: "ws-ghu-time", title: commitTime.title }, commitTime.label));

			const commitRow = typeof latest?.commitMessage === "string" && latest.commitMessage.trim() !== ""
				? h("div", { className: "ws-ghu-commit-row" },
					h("span", { className: "ws-ghu-commit-label" }, t("latestCommit")),
					h("span", { className: "ws-ghu-commit-msg", title: latest.commitMessage }, latest.commitMessage))
				: null;

			const confirmBox = state.confirming === true && latest !== undefined
				? h("div", { className: "ws-ghu-confirm", role: "region", "aria-label": t("confirmUpdate") },
					h("div", { className: "ws-ghu-confirm-head" },
						h("p", { className: "ws-ghu-confirm-title" }, formatText(t("updateConfirmTitle"), latestTag ?? latest.version)),
						h("span", { className: "ws-ghu-mono ws-ghu-time" }, latest.commit.slice(0, 7))),
					h("p", { className: "ws-ghu-confirm-desc" }, t("updateHint")),
					h("div", { className: "ws-ghu-confirm-actions" },
						h(primitives.Button, { variant: "primary", disabled: busy, onClick: () => void update() },
							state.phase === "updating" ? t("updating") : t("confirmUpdate")),
						h(primitives.Button, { variant: "outline", disabled: busy, onClick: () => patch({ confirming: false }) }, t("cancel")),
						state.phase === "updating"
							? h("span", { className: "ws-ghu-foot-meta", role: "status" }, t("updateBusyHint"))
							: null))
				: null;

			const banner = state.error !== null
				? h("div", { className: "ws-ghu-banner", "data-tone": "error", role: "alert" },
					h("span", { className: "ws-ghu-banner-icon" }, iconAlert()),
					h("span", null, state.error))
				: state.note !== null
					? h("div", { className: "ws-ghu-banner", "data-tone": state.noteTone, role: "status" },
						h("span", { className: "ws-ghu-banner-icon" }, state.noteTone === "warn" ? iconInfo() : iconCheck()),
						h("span", null, state.note))
					: null;

			const footMeta = flash !== null
				? h("span", { className: "ws-ghu-foot-meta", "data-tone": "ok", role: "status" }, iconCheck(), flash)
				: checkedTime !== null
					? h("span", { className: "ws-ghu-foot-meta" }, formatText(t("updateCheckedAt"), checkedTime))
					: null;

			const actions = state.confirming === true ? null : h("div", { className: "ws-actions" },
				available
					? h(primitives.Button, { variant: "primary", disabled: busy, onClick: () => patch({ confirming: true, note: null, error: null }) }, t("updateNow"))
					: null,
				h(primitives.Button, { variant: "outline", disabled: busy, onClick: () => void check(undefined, true) },
					state.phase === "checking" || state.phase === "loading" ? t("checkingUpdate") : t("checkUpdate")),
				footMeta);

			return h("section", { className: "ws-section", "data-section": "github-update" },
				h("div", { className: "ws-ghu-header" },
					h("div", { className: "ws-ghu-title-group" },
						h("h4", { className: "ws-title" }, t("updateTitle")),
						badge === null ? null : h("span", { className: "ws-ghu-badge", "data-state": badge.state },
							h("span", { className: badge.spin ? "ws-ghu-spinner" : "ws-ghu-badge-dot", "aria-hidden": true }),
							badge.label)),
					h("a", {
						className: "ws-ghu-repo ws-ghu-mono",
						href: repoUrl,
						target: "_blank",
						rel: "noreferrer noopener",
						title: t("updateRepoLink"),
					}, repoName, iconExternal())),
				h("p", { className: "ws-desc" }, t("updateDesc")),
				h("div", { className: "ws-panel" },
					h("div", { className: "ws-ghu-hero" }, versionBlock, metaCol),
					commitRow,
					confirmBox,
					banner),
				actions);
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
			// remote.pluginManager 仅在支持热更新的新宿主提供：通过子级 ctx.inject 按需挂载，
			// 避免缺少该服务的旧宿主把整个客户端插件（含 ExaPanel）卡在 PENDING 状态。
			ctx.inject(["remote.pluginManager"], (pmCtx) => {
				const applyUpdate = async (version, spec) => {
					const manager = pmCtx.remote.pluginManager;
					if (manager === undefined || typeof manager.updateBundle !== "function") throw new Error("pluginManager unavailable");
					return await manager.updateBundle("dsh-web-search", version, { spec });
				};
				pmCtx.slots.inject("plugins.detail.section", () => pmCtx.slots.register({
					name: "plugins.detail.section",
					id: "web-search-github-update",
					order: 20,
					locale: NS,
					inject: () => ({
						applyUpdate,
						log: (label, error) => console.error("[dsh-web-search]", label, error),
					}),
				}, GithubUpdateSection));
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
