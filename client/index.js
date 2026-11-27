/**
 * DSH 客户端半侧：在「插件 → dsh-web-search → 配置」里管理 Exa API Key 与计费开关。
 *
 * 密钥经 DSH 凭据域写入（ctx.remote.credentials.set），宿主侧插件用
 * ctx.credentials.resolve("EXA_API_KEY") 读取；开关写入该插件条目的
 * allowBillable 配置。客户端从不保存明文密钥。
 */
window.__ModuleLoader__.load({
	id: "dsh-web-search",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		const React = require("react");
		const NS = "dsh-web-search.settings";
		const REF = "EXA_API_KEY";
		const ENTRY = "web-search";

		const zh = {
			title: "网页搜索（Exa）",
			description: "配置 Exa API Key 后，插件会在启用计费通道时使用 Exa lite 档位（$4/1k 请求）。密钥写入 DSH 凭据库，不会出现在配置文件或日志里。",
			label: "Exa API Key",
			placeholder: "粘贴 Exa API Key（exa_…）",
			save: "保存",
			clear: "清除",
			configured: "已配置",
			missing: "未配置",
			loading: "读取中…",
			readonly: "凭据库不可写",
			loadFailed: "读取凭据状态失败",
			saveFailed: "保存失败，请检查密钥格式",
			saved: "已保存",
			cleared: "已清除",
			empty: "密钥不能为空",
			billing: "启用计费通道（allowBillable）",
			billingHint: "关闭时只使用匿名通道；打开后，匿名通道全部失败才会用上面的密钥。",
			billingFailed: "保存计费开关失败",
			hint: "Exa Starter 每月赠送 $10（约 2,500 次 lite 搜索），额度记账在插件内核里完成，用尽会自动跳过密钥通道。",
		};
		const en = {
			title: "Web search (Exa)",
			description: "With an Exa API key and billing enabled, the plugin uses Exa's lite tier ($4 per 1k requests). The key goes to the DSH credential store, never to config files or logs.",
			label: "Exa API key",
			placeholder: "Paste an Exa API key (exa_…)",
			save: "Save",
			clear: "Clear",
			configured: "Configured",
			missing: "Not configured",
			loading: "Loading…",
			readonly: "Credential store is read-only",
			loadFailed: "Could not read credential status",
			saveFailed: "Save failed; check the key format",
			saved: "Saved",
			cleared: "Cleared",
			empty: "The key cannot be empty",
			billing: "Allow billable channels (allowBillable)",
			billingHint: "When off, only anonymous channels run; when on, the key above is used after anonymous channels fail.",
			billingFailed: "Could not save the billing switch",
			hint: "Exa Starter grants $10 per month (about 2,500 lite searches). The budget is tracked in the plugin and skipped automatically when exhausted.",
		};

		/** 兼容 describe 的两种返回形态：单条视图或按 ref 的映射。 */
		function viewOf(response) {
			if (!response || response.ok !== true) return undefined;
			const value = response.value;
			if (!value || typeof value !== "object") return { configured: false, writable: true };
			const nested = value[REF];
			return nested && typeof nested === "object" ? nested : value;
		}

		function ExaKeyPanel(props) {
			const t = props.t;
			const [state, setState] = React.useState({ phase: "loading", configured: false, writable: true, value: "", message: null, tone: "muted", allowBillable: false });

			const refresh = React.useCallback(async () => {
				let response;
				try { response = await props.describe(); }
				catch { response = undefined; }
				const view = viewOf(response);
				if (view === undefined) {
					setState((current) => ({ ...current, phase: "ready", message: t("loadFailed"), tone: "error" }));
					return;
				}
				let allowBillable = false;
				try { allowBillable = props.allowBillable() === true; } catch { allowBillable = false; }
				setState((current) => ({ ...current, phase: "ready", configured: view.configured === true, writable: view.writable !== false, allowBillable }));
			}, [props.describe, props.allowBillable, t]);

			React.useEffect(() => { void refresh(); }, [refresh]);

			const onSave = async () => {
				const value = state.value.trim();
				if (value.length === 0) { setState((current) => ({ ...current, message: t("empty"), tone: "error" })); return; }
				setState((current) => ({ ...current, phase: "saving", message: null }));
				try {
					await props.set(value);
					setState((current) => ({ ...current, phase: "ready", value: "", message: t("saved"), tone: "ok" }));
					await refresh();
				} catch {
					setState((current) => ({ ...current, phase: "ready", message: t("saveFailed"), tone: "error" }));
				}
			};

			const onClear = async () => {
				setState((current) => ({ ...current, phase: "saving", message: null }));
				try {
					await props.unset();
					setState((current) => ({ ...current, phase: "ready", value: "", message: t("cleared"), tone: "ok" }));
					await refresh();
				} catch {
					setState((current) => ({ ...current, phase: "ready", message: t("saveFailed"), tone: "error" }));
				}
			};

			const onToggleBilling = async (event) => {
				const next = event.target.checked;
				setState((current) => ({ ...current, allowBillable: next, message: null }));
				try {
					const saved = await props.setAllowBillable(next);
					if (saved === false) throw new Error("not saved");
				} catch {
					setState((current) => ({ ...current, allowBillable: !next, message: t("billingFailed"), tone: "error" }));
				}
			};

			const busy = state.phase === "saving";
			const disabled = busy || state.writable === false;
			const status = state.phase === "loading" ? t("loading") : state.configured ? t("configured") : t("missing");
			const note = state.writable === false ? t("readonly") : state.message;

			return React.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "10px", padding: "4px 0" } },
				React.createElement("h3", { style: { margin: 0, fontSize: "14px", fontWeight: 600 } }, t("title")),
				React.createElement("p", { style: { margin: 0, opacity: 0.75, lineHeight: 1.5 } }, t("description")),
				React.createElement("label", { style: { display: "flex", flexDirection: "column", gap: "6px", fontSize: "13px" } },
					React.createElement("span", null, t("label"), " ", React.createElement("span", { style: { opacity: 0.6 } }, "· " + status)),
					React.createElement("input", {
						type: "password",
						value: state.value,
						placeholder: t("placeholder"),
						disabled,
						onChange: (event) => setState((current) => ({ ...current, value: event.target.value })),
						style: { padding: "7px 9px", borderRadius: "6px", border: "1px solid rgba(127,127,127,0.4)", background: "transparent", color: "inherit", font: "inherit" },
					}),
				),
				React.createElement("div", { style: { display: "flex", gap: "8px" } },
					React.createElement("button", { type: "button", disabled: disabled, onClick: onSave, style: { padding: "6px 14px", borderRadius: "6px", cursor: disabled ? "default" : "pointer" } }, t("save")),
					React.createElement("button", { type: "button", disabled: disabled || !state.configured, onClick: onClear, style: { padding: "6px 14px", borderRadius: "6px", cursor: disabled || !state.configured ? "default" : "pointer" } }, t("clear")),
				),
				React.createElement("label", { style: { display: "flex", alignItems: "center", gap: "8px", fontSize: "13px" } },
					React.createElement("input", { type: "checkbox", checked: state.allowBillable, disabled: busy, onChange: onToggleBilling }),
					React.createElement("span", null, t("billing")),
				),
				React.createElement("p", { style: { margin: 0, fontSize: "12px", opacity: 0.65, lineHeight: 1.5 } }, t("billingHint")),
				note === null ? null : React.createElement("p", { style: { margin: 0, fontSize: "12px", color: state.tone === "error" ? "#d9534f" : "inherit", opacity: state.tone === "muted" ? 0.65 : 0.9 } }, note),
				React.createElement("p", { style: { margin: 0, fontSize: "12px", opacity: 0.65, lineHeight: 1.5 } }, t("hint")),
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
					describe: () => ctx.remote.credentials.describe(REF),
					set: (value) => ctx.remote.credentials.set(REF, value),
					unset: () => typeof ctx.remote.credentials.unset === "function" ? ctx.remote.credentials.unset(REF) : Promise.reject(new Error("unset unavailable")),
					allowBillable: () => form().getSnapshot().value?.allowBillable === true,
					setAllowBillable: (value) => form().set("allowBillable", value),
				}),
			}, ExaKeyPanel));
		}

		exports.apply = apply;
		exports.inject = ["remote", "slots", "locale", "configForms"];
		exports.NS = NS;
		return module.exports;
	},
});
