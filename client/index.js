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
			updateDesc: "从 GitHub main 检查最新版本与提交。更新由 DSH 插件管理器执行，会短暂停止并重新加载插件。",
			currentVersion: "当前版本",
			latestVersion: "最新版本",
			latestCommit: "最新提交",
			checkUpdate: "检查更新",
			checkingUpdate: "检查中…",
			updateNow: "立即更新",
			upToDate: "已是最新版本",
			updateAvailable: "有新版本可用",
			updateUnavailable: "无法连接宿主检查更新",
			updateFailed: "检查 GitHub 更新失败",
			updateUnknown: "未知",
			updateHint: "更新需要 DSH 插件管理器确认；客户端界面变化可能需要刷新页面。",
			updateHandedOff: "已交给插件管理器，请在弹窗中确认。",
			confirmUpdate: "确认更新",
			cancel: "取消",
			updating: "更新中…",
			updateConfirm: (version) => `确认更新到 ${version}？更新会短暂停止并重新加载插件。`,
			updateApplied: "已热更新，插件正在重新加载。",
			updateRestartRequired: "更新已安装，但需要重启 DSH 才能生效。",
			updateInstalled: "更新已安装。",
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
			updateDesc: "Checks the latest version and commit on GitHub main. DSH's plugin manager performs the update, briefly stopping and reloading the plugin.",
			currentVersion: "Current",
			latestVersion: "Latest",
			latestCommit: "Commit",
			checkUpdate: "Check for updates",
			checkingUpdate: "Checking…",
			updateNow: "Update now",
			upToDate: "Up to date",
			updateAvailable: "Update available",
			updateUnavailable: "Cannot reach the host update check",
			updateFailed: "Could not check GitHub updates",
			updateUnknown: "Unknown",
			updateHint: "The update needs confirmation in DSH's plugin manager; client UI changes may require a page refresh.",
			updateHandedOff: "Handed to the plugin manager; confirm in the dialog.",
			confirmUpdate: "Confirm update",
			cancel: "Cancel",
			updating: "Updating…",
			updateConfirm: (version) => `Update to ${version}? The plugin will briefly stop and reload.`,
			updateApplied: "Updated; the plugin is reloading.",
			updateRestartRequired: "The update is installed but needs a DSH restart.",
			updateInstalled: "Update installed.",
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
.ws-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; font-variant-numeric: tabular-nums; }
.ws-update-link { color: var(--dsw-alias-label-secondary); text-decoration: underline; text-underline-offset: 2px; }
.ws-warning { margin: 12px 0 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-state-warn-label, var(--dsw-alias-label-secondary)); }
.ws-footnote { margin: 12px 0 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }
`;
		function ensureStyles() {
			if (typeof document === "undefined" || document.getElementById(STYLE_ID) !== null) return;
			const style = document.createElement("style");
			style.id = STYLE_ID;
			style.textContent = CSS;
			document.head.appendChild(style);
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

		/** 版本号比较：核心数字段优先，稳定版高于同号预发布版。 */
		function compareVersions(a, b) {
			const parse = (value) => {
				const [core, pre] = String(value).split("-", 2);
				return { core: core.split(".").map((part) => Number.parseInt(part, 10) || 0), pre };
			};
			const left = parse(a);
			const right = parse(b);
			for (let index = 0; index < 3; index++) {
				const x = left.core[index] ?? 0;
				const y = right.core[index] ?? 0;
				if (x !== y) return x > y ? 1 : -1;
			}
			if (left.pre === right.pre) return 0;
			if (left.pre === undefined) return 1;
			if (right.pre === undefined) return -1;
			return left.pre > right.pre ? 1 : -1;
		}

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
				confirming: false,
			});
			const patch = (next) => setState((current) => ({ ...current, ...next }));

			const check = React.useCallback(async (isCancelled = () => false) => {
				if (!target) return;
				patch({ phase: "checking", error: null, note: null, confirming: false });
				let latest;
				try {
					if (typeof fetch !== "function") throw new Error("fetch unavailable");
					const response = await fetch("/web-search/github-update", { headers: { accept: "application/json" } });
					if (!response.ok) throw new Error("HTTP " + response.status);
					const value = await response.json();
					if (!value || typeof value.version !== "string" || typeof value.spec !== "string" || typeof value.commit !== "string") throw new Error("invalid response");
					latest = value;
				} catch (error) {
					if (isCancelled()) return;
					props.log?.("github update check failed", error);
					patch({ phase: "ready", installed: undefined, latest: undefined, error: t("updateUnavailable") });
					return;
				}
				if (isCancelled()) return;
				patch({ phase: "ready", installed: typeof latest.installed === "string" ? latest.installed : undefined, latest, error: null });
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
			const busy = state.phase === "loading" || state.phase === "checking" || state.phase === "updating";
			const update = async () => {
				if (!available || state.confirming !== true || typeof props.applyUpdate !== "function") return;
				patch({ phase: "updating", error: null, note: null });
				try {
					const answer = await props.applyUpdate(latest.version, latest.spec);
					if (!answer || answer.ok !== true) throw new Error(answer?.error?.message ?? "update failed");
					const application = answer.value?.application;
					patch({
						phase: "ready",
						confirming: false,
						note: application === "applied"
							? t("updateApplied")
							: application === "restart-required"
								? t("updateRestartRequired")
								: t("updateInstalled"),
					});
				} catch (error) {
					props.log?.("pluginManager.update failed", error);
					patch({ phase: "ready", confirming: false, error: t("updateFailed") });
				}
			};

			return h("section", { className: "ws-section" },
				h("h4", { className: "ws-title" }, t("updateTitle")),
				h("p", { className: "ws-desc" }, t("updateDesc")),
				h("div", { className: "ws-panel" },
					h("div", { className: "ws-row" },
						h("span", { className: "ws-label" }, t("currentVersion")),
						h("span", { className: "ws-mono" }, installed ?? t("updateUnknown"))),
					h("div", { className: "ws-row" },
						h("span", { className: "ws-label" }, t("latestVersion")),
						h("span", { className: "ws-mono" }, latest?.version ?? (busy ? t("checkingUpdate") : t("updateUnknown")))),
					latest === undefined ? null : h("div", { className: "ws-row" },
						h("span", { className: "ws-label" }, t("latestCommit")),
						h("a", { className: "ws-mono ws-update-link", href: latest.commitUrl, target: "_blank", rel: "noreferrer noopener" }, latest.commit.slice(0, 7)))),
				h("div", { className: "ws-actions" },
					h(primitives.Button, { variant: "outline", disabled: busy, onClick: () => void check() }, busy ? t("checkingUpdate") : t("checkUpdate")),
					available && state.confirming !== true ? h(primitives.Button, { disabled: busy, onClick: () => patch({ confirming: true, note: null, error: null }) }, t("updateNow")) : null,
					state.confirming === true ? h(primitives.Button, { disabled: busy, onClick: () => void update() }, busy ? t("updating") : t("confirmUpdate")) : null,
					state.confirming === true ? h(primitives.Button, { variant: "outline", disabled: busy, onClick: () => patch({ confirming: false }) }, t("cancel")) : null,
					state.error !== null ? h("span", { className: "ws-status", "data-tone": "error", role: "alert" }, state.error) : null,
					state.note !== null ? h("span", { className: "ws-status", "data-tone": "ok", role: "status" }, state.note) : null),
				state.confirming === true
					? h("p", { className: "ws-hint" }, t("updateConfirm")(latest.version))
					: h("p", { className: "ws-hint" }, available ? t("updateAvailable") : (state.phase === "ready" && state.error === null ? t("upToDate") : t("updateHint"))),
			);
		}

		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, { zh, en }), "web-search: dictionaries");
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
			const t = ctx.locale.bind(NS);
			const applyUpdate = async (version, spec) => {
				const manager = ctx.remote.pluginManager;
				if (manager === undefined || typeof manager.updateBundle !== "function") throw new Error("pluginManager unavailable");
				return await manager.updateBundle("dsh-web-search", version, { spec });
			};
			ctx.slots.inject("plugins.detail.section", () => ctx.slots.register({
				name: "plugins.detail.section",
				id: "web-search-github-update",
				order: 20,
				locale: NS,
				inject: () => ({
					applyUpdate,
					log: (label, error) => console.error("[dsh-web-search]", label, error),
				}),
			}, GithubUpdateSection));
		}

		exports.apply = apply;
		// Cordis 按服务名声明依赖：remote.<命名空间> 必须逐个写出，
		// 只声明 remote 只得到外层服务，取子服务会被拒绝。
		exports.inject = ["remote", "remote.credentials", "remote.pluginManager", "slots", "locale", "configForms"];
		exports.NS = NS;
		return module.exports;
	},
});
