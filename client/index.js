/**
 * DSH 客户端半侧：在「插件 → dsh-web-search → 配置」里管理 Exa API Key 与计费开关。
 *
 * 视觉沿用 DSH 官方插件页的构件（SettingsSecretField / Switch / Button / Tag），
 * 不自定义输入框与开关，保证与设置页一致的观感与交互。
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
		const PANEL_STYLE_ID = "dsh-web-search-panel-style";

		const zh = {
			title: "Exa 搜索",
			description: "配置 API Key 后，启用计费通道时使用 Exa lite 档位（$4/1k 请求）。密钥写入 DSH 凭据库，不进入配置文件或日志。",
			keyLabel: "Exa API Key",
			keyHint: "在 dashboard.exa.ai 创建；可用环境变量 EXA_API_KEY 覆盖，环境变量优先。",
			configured: "已配置",
			unset: "未配置",
			readonly: "凭据库不可写",
			billingTitle: "启用计费通道",
			billingHint: "关闭时只使用匿名通道；打开后，匿名通道全部失败才会使用上面的密钥。保存后立即生效。",
			save: "保存密钥",
			clear: "清除密钥",
			saving: "保存中…",
			saved: "已保存",
			cleared: "已清除",
			empty: "请先填入 API Key",
			saveFailed: "保存失败，请检查密钥格式或凭据库状态",
			clearFailed: "清除失败，请稍后重试",
			billingFailed: "计费开关保存失败，请重试",
			loadFailed: "读取凭据状态失败，可尝试重新打开本页",
			footnote: "Exa Starter 每月赠送 $10（约 2,500 次 lite 搜索）。额度记账在内核完成，用尽后自动跳过密钥通道，其余匿名通道不受影响。",
			budgetTitle: "本月额度",
			budgetUsage: (spent, limit, remaining) => `已用 $${spent} / $${limit}，剩余 $${remaining}`,
			budgetTodayTitle: "今日额度",
			budgetTodayUsage: (spent, limit) => `已用 $${spent} / $${limit}`,
			budgetUnavailable: "本月额度暂时读不到（改用搜索结果里的通道提示）。",
			clearCooldown: "清除冷却",
			cooldownCleared: (count) => (count > 0 ? `已清除 ${count} 个通道的冷却` : "当前没有处于冷却的通道"),
			cooldownFailed: "清除冷却失败，请重试",
			cooldownUnavailable: "当前环境不支持清除冷却",
			budgetEmpty: "额度已用完，计费通道已停用；匿名通道不受影响。",
			tier: "lite · $4/1k",
		};
		const en = {
			title: "Exa search",
			description: "With an API key, billing-enabled requests use Exa's lite tier ($4 per 1k). The key goes to the DSH credential store, never to config files or logs.",
			keyLabel: "Exa API key",
			keyHint: "Create one at dashboard.exa.ai; the EXA_API_KEY environment variable still takes precedence.",
			configured: "Configured",
			unset: "Not configured",
			readonly: "Credential store is read-only",
			billingTitle: "Allow billable channels",
			billingHint: "When off, only anonymous channels run; when on, the key above is used after anonymous channels fail. Takes effect immediately.",
			save: "Save key",
			clear: "Clear key",
			saving: "Saving…",
			saved: "Saved",
			cleared: "Cleared",
			empty: "Enter an API key first",
			saveFailed: "Save failed; check the key format or the credential store",
			clearFailed: "Clear failed; try again",
			billingFailed: "Could not save the billing switch; try again",
			loadFailed: "Could not read the credential status; reopen this page",
			footnote: "Exa Starter grants $10 per month (about 2,500 lite searches). The budget is tracked in the kernel and skipped once exhausted; other channels are unaffected.",
			budgetTitle: "This month",
			budgetUsage: (spent, limit, remaining) => `$${spent} of $${limit} used, $${remaining} left`,
			budgetTodayTitle: "Today",
			budgetTodayUsage: (spent, limit) => `$${spent} of $${limit} used`,
			budgetUnavailable: "Budget unavailable right now; the search result carries the channel note instead.",
			clearCooldown: "Clear cooldowns",
			cooldownCleared: (count) => (count > 0 ? `Cleared cooldowns for ${count} channel(s)` : "No channel is cooling down"),
			cooldownFailed: "Could not clear cooldowns; try again",
			cooldownUnavailable: "This environment cannot clear cooldowns",
			budgetEmpty: "Budget exhausted: billable channels are disabled. Anonymous channels still work.",
			tier: "lite · $4/1k",
		};

		/** 面板的自有布局样式：只负责间距与文字层级，构件本身由 primitives 提供。 */
		const CSS = `
.ws-exa-panel { display: flex; flex-direction: column; gap: 16px; }
.ws-exa-head { display: flex; align-items: center; gap: 8px; }
.ws-exa-title { font-size: 14px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.ws-exa-desc { margin: 0; font-size: 13px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }
.ws-exa-toggle { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 12px 0; border-top: 1px solid var(--dsw-alias-border-l2); }
.ws-exa-toggle-text { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.ws-exa-toggle-title { font-size: 13px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.ws-exa-toggle-hint { margin: 0; font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-tertiary); }
.ws-exa-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ws-exa-status { font-size: 12px; line-height: 1.5; }
.ws-exa-status[data-tone="ok"] { color: var(--dsw-alias-label-secondary); }
.ws-exa-status[data-tone="error"] { color: var(--dsw-alias-state-error-primary, var(--dsw-alias-label-error)); }
.ws-exa-status[data-tone="muted"] { color: var(--dsw-alias-label-tertiary); }
.ws-exa-footnote { margin: 0; font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-tertiary); }
.ws-exa-budget { display: flex; align-items: baseline; gap: 8px; font-size: 13px; }
.ws-exa-budget-title { color: var(--dsw-alias-label-tertiary); }
.ws-exa-budget-value { font-weight: 600; color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; }
.ws-exa-budget-today { color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
.ws-exa-warning { margin: 0; font-size: 12px; line-height: 1.6; color: var(--dsw-alias-state-warn-label, var(--dsw-alias-label-secondary)); }
`;
		function ensureStyles() {
			if (typeof document === "undefined" || document.getElementById(PANEL_STYLE_ID) !== null) return;
			const style = document.createElement("style");
			style.id = PANEL_STYLE_ID;
			style.textContent = CSS;
			document.head.appendChild(style);
		}

		/**
		 * 归一化凭据视图。
		 *
		 * 远端 `credentials.describe` 的入参是 ref 数组、返回按 ref 建键的映射；
		 * 这里同时容忍单条视图，避免旧宿主形态让面板整体报错。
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

		/** 凭据，发送走行内按钮，状态与错误都收敛在一行里。 */
		function ExaKeyPanel(props) {
			const t = props.t;
			ensureStyles();
			const [state, setState] = React.useState({
				phase: "loading",
				configured: false,
				writable: true,
				draft: "",
				allowBillable: false,
				status: null,
				tone: "muted",
				budget: undefined,
			});
			const patch = (next) => setState((current) => ({ ...current, ...next }));

			const refresh = React.useCallback(async () => {
				let view;
				try { view = await props.describe(); } catch (error) {
					// 面板只显示一句人话，原始原因留给页面控制台，便于下次定位。
					props.log?.("credentials.describe failed", error);
					view = undefined;
				}
				if (view === undefined) {
					patch({ phase: "ready", status: t("loadFailed"), tone: "error" });
					return;
				}
				let allowBillable = false;
				try { allowBillable = props.allowBillable() === true; } catch { allowBillable = false; }
				let budget;
				try { budget = await props.budget(); } catch { budget = undefined; }
				patch({ phase: "ready", configured: view.configured === true, writable: view.writable !== false, allowBillable, budget });
			}, [props.describe, props.allowBillable, props.budget, t]);

			React.useEffect(() => { void refresh(); }, [refresh]);

			const busy = state.phase === "saving";
			const locked = state.writable === false;
			const canSave = !busy && !locked && state.draft.trim().length > 0;

			const onSave = async () => {
				const value = state.draft.trim();
				if (value.length === 0) { patch({ status: t("empty"), tone: "error" }); return; }
				patch({ phase: "saving", status: t("saving"), tone: "muted" });
				try {
					await props.set(value);
					patch({ phase: "ready", draft: "", status: t("saved"), tone: "ok" });
					await refresh();
				} catch {
					patch({ phase: "ready", status: t("saveFailed"), tone: "error" });
				}
			};
			const onClear = async () => {
				patch({ phase: "saving", status: t("saving"), tone: "muted" });
				try {
					await props.unset();
					patch({ phase: "ready", draft: "", status: t("cleared"), tone: "ok" });
					await refresh();
				} catch {
					patch({ phase: "ready", status: t("clearFailed"), tone: "error" });
				}
			};
			const onClearCooldown = async () => {
				patch({ status: t("saving"), tone: "muted" });
				let cleared;
				try { cleared = await props.clearCooldowns(); } catch { cleared = undefined; }
				if (cleared === undefined) {
					patch({ status: t("cooldownFailed"), tone: "error" });
					return;
				}
				patch({ status: t("cooldownCleared")(cleared), tone: cleared > 0 ? "ok" : "muted" });
			};

			const onToggleBilling = async (next) => {
				// 开关立即落盘：与官方设置页的开关一致，不额外要求点保存。
				patch({ allowBillable: next, status: null, tone: "muted" });
				try {
					const saved = await props.setAllowBillable(next);
					if (saved === false) throw new Error("not saved");
				} catch {
					patch({ allowBillable: !next, status: t("billingFailed"), tone: "error" });
				}
			};

			const stateLabel = state.phase === "loading" ? t("configured") : state.configured ? t("configured") : t("unset");

			return h("div", { className: "ws-exa-panel" },
				h("div", { className: "ws-exa-head" },
					h("span", { className: "ws-exa-title" }, t("title")),
					h(primitives.Tag, { tone: "outline" }, t("tier")),
				),
				h("p", { className: "ws-exa-desc" }, t("description")),
				h(primitives.SettingsSecretField, {
					id: "dsh-web-search-exa-key",
					label: t("keyLabel"),
					hint: locked ? t("readonly") : t("keyHint"),
					text: state.draft,
					disabled: busy || locked,
					configured: state.configured,
					stateLabel,
					onEdit: (text) => patch({ draft: text, status: null, tone: "muted" }),
				}),
				h("div", { className: "ws-exa-toggle" },
					h("div", { className: "ws-exa-toggle-text" },
						h("span", { className: "ws-exa-toggle-title" }, t("billingTitle")),
						h("p", { className: "ws-exa-toggle-hint" }, t("billingHint")),
					),
					h(primitives.Switch, {
						checked: state.allowBillable,
						disabled: busy,
						label: t("billingTitle"),
						onChange: onToggleBilling,
					}),
				),
				h("div", { className: "ws-exa-actions" },
					h(primitives.Button, { disabled: !canSave, onClick: onSave }, busy ? t("saving") : t("save")),
					h(primitives.Button, {
						variant: "outline",
						disabled: busy || locked || !state.configured,
						onClick: onClear,
					}, t("clear")),
					h(primitives.Button, {
						variant: "outline",
						disabled: busy,
						onClick: onClearCooldown,
					}, t("clearCooldown")),
					state.status === null ? null : h("span", {
						className: "ws-exa-status",
						"data-tone": state.tone,
						role: state.tone === "error" ? "alert" : "status",
					}, state.status),
				),
				state.budget === undefined ? null : h("div", { className: "ws-exa-budget" },
					h("span", { className: "ws-exa-budget-title" }, t("budgetTitle")),
					h("span", { className: "ws-exa-budget-value" },
						t("budgetUsage")(
							state.budget.spentUsd.toFixed(2),
							state.budget.limitUsd.toFixed(0),
							state.budget.remainingUsd.toFixed(2),
						)),
					typeof state.budget.dailyLimitUsd === "number" && state.budget.dailyLimitUsd > 0
						? h("span", { className: "ws-exa-budget-today" },
							t("budgetTodayTitle") + " " + t("budgetTodayUsage")(
								state.budget.spentTodayUsd.toFixed(2),
								state.budget.dailyLimitUsd.toFixed(2),
							))
						: null,
				),
				state.budget !== undefined && (state.budget.remainingUsd <= 0 || (typeof state.budget.dailyLimitUsd === "number" && state.budget.dailyLimitUsd > 0 && state.budget.spentTodayUsd >= state.budget.dailyLimitUsd))
					? h("p", { className: "ws-exa-warning", role: "status" }, t("budgetEmpty"))
					: null,
				h("p", { className: "ws-exa-footnote" }, t("footnote")),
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
					// 额度快照由宿主只读路由提供；拿不到（例如 Electron 的 file:// 页面）就返回 undefined。
					budget: async () => {
						if (typeof fetch !== "function") return undefined;
						let response;
						// 拿不到就当作没有：Electron 的 file:// 页面、或宿主没挂 webServer 时都会走到这里。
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
					// 清除冷却同样只走宿主路由；拿不到就返回 undefined，面板据此报「不支持」。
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
			}, ExaKeyPanel));
		}

		exports.apply = apply;
		// Cordis 按服务名声明依赖：remote.<命名空间> 必须逐个写出，
		// 只声明 remote 只得到外层服务，取子服务会被拒绝。
		exports.inject = ["remote", "remote.credentials", "slots", "locale", "configForms"];
		exports.NS = NS;
		return module.exports;
	},
});
