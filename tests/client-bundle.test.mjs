/** DSH 客户端 bundle 的契约校验：清单、注入声明与面板读写。
 *
 * 这里用真实的 Cordis 上下文挂载插件，而不是手搓 ctx 对象：远端命名空间是
 * 一个个独立注册的服务（`remote.credentials`），只声明 `remote` 拿不到子服务。
 * 手写替身会掩盖这类注入缺陷，正是它让面板长期停在「读取凭据状态失败」。
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Context, Service } from "@deepseek-ai/cordis";

const root = new URL("../", import.meta.url);
const REF = "EXA_API_KEY";

/** 加载 bundle，返回它注册的模块导出。 */
function loadBundle(source) {
	const fakeReact = {
		Fragment: "Fragment",
		createElement: (...args) => ({ args }),
		useSyncExternalStore: (_subscribe, read) => read(),
		useState: (value) => [value, () => {}],
		useEffect: () => {},
		useCallback: (fn) => fn,
	};
	const fakePrimitives = new Proxy({}, {
		get: (_target, name) => (props) => ({ args: [String(name), props], name }),
	});
	let moduleExports;
	globalThis.window = { __ModuleLoader__: { load: (entry) => {
		assert.equal(entry.id, "dsh-web-search");
		moduleExports = entry.factory((name) => {
			if (name === "react") return fakeReact;
			if (name === "@deepseek-ai/dsh-client-ui-primitives") return fakePrimitives;
			throw new Error("unexpected module: " + name);
		});
	} } };
	new Function(source)();
	return moduleExports;
}

/** 用真实 Cordis 把 bundle 与它 inject 的服务一起挂起来。 */
async function mount(bundle, services) {
	const ctx = new Context();
	const providers = ctx.plugin({ apply(providerCtx) {
		for (const [name, service] of Object.entries(services)) {
			Object.assign(new Service(providerCtx, name), service);
		}
	} });
	await providers;
	const client = ctx.plugin(bundle);
	await client;
	return { dispose: async () => { await client.dispose(); await providers.dispose(); } };
}

test("面板字体：macOS 用苹方、Windows 用 MiSans，原生控件继承字体", async () => {
  const source = await readFile(new URL("client/index.js", root), "utf8");
  assert.match(source, /font-family:\s*"PingFang SC",\s*"MiSans"/u, "字体栈必须先苹方、再 MiSans");
  assert.match(source, /\.ws-section button,[\s\S]*?font-family:\s*inherit/u, "原生控件必须继承字体");
});

test("manifest 声明 web 客户端并导出 ./client", async () => {
	const pkg = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
	assert.equal(pkg.dsh.client.platform, "web");
	assert.ok(Array.isArray(pkg.dsh.client.inject));
	assert.equal(pkg.exports["./client"].default, "./client/index.js");
	assert.ok(pkg.files.includes("client"));
});

test("必需服务逐个声明：remote.credentials 不能靠 remote 顺带，且缺少 remote.pluginManager 不阻塞配置面板", async () => {
	const bundle = loadBundle(await readFile(new URL("client/index.js", root), "utf8"));
	assert.deepEqual(bundle.inject, ["remote", "remote.credentials", "slots", "locale", "configForms"]);

	// 反证：只声明 remote 时，真实 Cordis 会拒绝取子服务。
	const ctx = new Context();
	const providers = ctx.plugin({ apply(providerCtx) {
		Object.assign(new Service(providerCtx, "remote"), {});
		Object.assign(new Service(providerCtx, "remote.credentials"), {
			describe: async () => ({ ok: true, value: {} }),
		});
	} });
	await providers;
	// Cordis 把 apply 抛出的错误收进 fiber 状态，所以在这里自己接住再断言。
	let failure;
	const partial = ctx.plugin({ inject: ["remote"], apply(applyCtx) {
		try { applyCtx.remote.credentials; } catch (error) { failure = error; }
	} });
	await partial;
	assert.match(failure?.message ?? "", /cannot get property "remote.credentials" without inject/u);
	await providers.dispose();
});

test("面板注册 plugins.bundle.config，并按远端契约读写凭据", async () => {
	const bundle = loadBundle(await readFile(new URL("client/index.js", root), "utf8"));
	const calls = { locale: [], slots: [], config: [] };
	let registered;
	let registeredComponent;
	const services = {
		locale: {
			register: (ns, dict) => { calls.locale.push([ns, dict]); },
			bind: () => (key) => String(key),
		},
		slots: {
			inject: (name, register) => { calls.slots.push([name, register]); },
			register: (definition, component) => { registered = definition; registeredComponent = component; return { dispose() {} }; },
		},
		remote: {},
		"remote.pluginManager": {
			updateBundle: async (name, version, options) => {
				calls.update = [name, version, options];
				return { ok: true, value: { application: "applied" } };
			},
		},
		"remote.credentials": {
			// 远端契约：入参是 ref 数组，返回按 ref 建键的映射。
			describe: async (refs) => {
				assert.ok(Array.isArray(refs), "describe 必须收到 ref 数组");
				calls.describeRefs = refs;
				return { ok: true, value: { [refs[0]]: { configured: true, writable: true } } };
			},
			set: async (ref, value) => { calls.set = [ref, value]; },
			unset: async (ref) => { calls.unset = ref; },
		},
		configForms: { get: (id) => ({
			getSnapshot: () => ({ value: { allowBillable: true, debugTiming: false } }),
			set: (key, value) => { calls.config.push([id, key, value]); return true; },
		}) },
	};

	const mounted = await mount(bundle, services);
	try {
		assert.equal(calls.locale.length, 1);
		assert.equal(calls.locale[0][0], "dsh-web-search.settings");
		// 面板文案必须齐全，避免渲染出 undefined。
		for (const key of ["title", "description", "keyLabel", "keyHint", "configured", "unset", "readonly", "billingTitle", "billingHint", "budgetTitle", "budgetTodayTitle", "budgetEmpty", "save", "clear", "clearCooldown", "saving", "saved", "cleared", "empty", "saveFailed", "clearFailed", "billingFailed", "loadFailed", "cooldownFailed", "footnote", "updateTitle", "updateDesc", "updateBadgeAvailable", "updateSource", "latestCommit", "checkUpdate", "checkingUpdate", "updateNow", "updateUnavailable", "updateConfirmHint", "confirmUpdate", "cancel", "updateClose", "updateFinish", "updateRetry", "updating", "updateBusyHint", "updateAppliedTitle", "updateApplied", "updateRestartTitle", "updateRestartRequired", "updateInstalled"]) {
			assert.equal(typeof calls.locale[0][1].zh[key], "string", key);
			assert.equal(typeof calls.locale[0][1].en[key], "string", key);
		}
		// 额度文案是函数：调用时必须给出可直接展示的中文/英文句子。
		assert.equal(calls.locale[0][1].zh.budgetRemaining("$9.88"), "剩余 $9.88");
		assert.equal(calls.locale[0][1].en.budgetRemaining("$9.88"), "$9.88 left");
		assert.equal(calls.locale[0][1].zh.budgetTodayUsage("$0.02", "$1.00"), "今日已用 $0.02 / $1.00");
		assert.equal(calls.locale[0][1].zh.updateNow.replace("{version}", "0.11.24"), "升级到 0.11.24");
		assert.equal(calls.locale[0][1].en.updateNow.replace("{version}", "0.11.24"), "Upgrade to 0.11.24");
		assert.equal(calls.slots.length, 3);
		assert.equal(calls.slots[0][0], "plugins.bundle.config");
		calls.slots[0][1]();
		assert.equal(registered.name, "plugins.bundle.config");
		assert.equal(registered.key, "dsh-web-search");
		assert.equal(registered.locale, "dsh-web-search.settings");

		const injected = registered.inject();
		// 契约：按 ref 建键的映射要能归一化出 configured。
		assert.deepEqual(await injected.describe(), { configured: true, writable: true });
		assert.deepEqual(calls.describeRefs, [REF]);

		await injected.set("exa-value");
		assert.deepEqual(calls.set, [REF, "exa-value"]);
		await injected.unset();
		assert.equal(calls.unset, REF);

		// 额度读取失败（无该路由）必须返回 undefined，而不是抛错或显示 0。
		assert.equal(await injected.budget(), undefined);
		assert.equal(injected.allowBillable(), true);
		// 调试日志是可选开关：默认关，能读也能写。
		assert.equal(injected.debugTiming(), false);
		await injected.setDebugTiming(true);
		await injected.setAllowBillable(false);
		assert.deepEqual(calls.config, [["web-search", "debugTiming", true], ["web-search", "allowBillable", false]]);
		// 结构沿用官方设置卡片的节奏：标题 / 说明 / 灰底字段面板 / 操作行 / 脚注。
		const tree = renderPanel(registeredComponent, injected);
		const classes = collectClasses(tree);
		for (const expected of ["ws-section", "ws-title", "ws-desc", "ws-panel", "ws-field", "ws-row", "ws-actions", "ws-footnote"]) {
			assert.ok(classes.has(expected), `缺少官方结构类：${expected}`);
		}
		assert.equal(calls.slots[1][0], "plugins.detail.badge");
		calls.slots[1][1]();
		assert.equal(registered.name, "plugins.detail.badge");
		assert.equal(registered.id, "web-search-github-update-badge");
		assert.equal(registered.locale, "dsh-web-search.settings");
		const badgeInjected = registered.inject();
		const badgeComponent = registeredComponent;
		assert.equal(typeof badgeInjected.store?.getSnapshot, "function");

		assert.equal(calls.slots[2][0], "plugins.detail.actions");
		calls.slots[2][1]();
		assert.equal(registered.name, "plugins.detail.actions");
		assert.equal(registered.id, "web-search-github-update-actions");
		assert.equal(registered.locale, "dsh-web-search.settings");
		const actionsInjected = registered.inject();
		const actionsComponent = registeredComponent;
		assert.equal(actionsInjected.store, badgeInjected.store, "标题徽标与顶部按钮必须共享同一份更新状态");
		assert.equal(typeof actionsInjected.applyUpdate, "function");
		const answer = await actionsInjected.applyUpdate("0.11.19", "github:Luca4Don3/dsh-web-search#c9988bb0d9bc138805935f195c425c9eb46be71d");
		assert.equal(answer.ok, true);
		assert.deepEqual(calls.update, ["dsh-web-search", "0.11.19", { spec: "github:Luca4Don3/dsh-web-search#c9988bb0d9bc138805935f195c425c9eb46be71d" }]);
		// 更新按钮与标题徽标只出现在 dsh-web-search 的 bundle 详情页，不是全局 Plugins 页。
		const detail = renderPanel(actionsComponent, {
			subject: { kind: "bundle", pkg: { name: "dsh-web-search", version: "0.11.23" } },
			...actionsInjected,
		});
		const detailClasses = collectClasses(detail);
		assert.ok(detailClasses.has("ws-ghu-action"), "详情页顶部更新操作区缺少按钮类 ws-ghu-action");
		assert.equal(renderPanel(actionsComponent, {
			subject: { kind: "bundle", pkg: { name: "another-plugin" } },
			...actionsInjected,
		}), null);
		assert.equal(renderPanel(badgeComponent, {
			subject: { kind: "bundle", pkg: { name: "another-plugin" } },
			...badgeInjected,
		}), null);
	} finally {
		delete globalThis.window;
		await mounted.dispose();
	}
});

test("缺少 remote.pluginManager 的旧宿主仍能正常挂载 ExaPanel，不注册更新区域", async () => {
	const bundle = loadBundle(await readFile(new URL("client/index.js", root), "utf8"));
	const slots = [];
	const mounted = await mount(bundle, {
		locale: { register: () => {}, bind: () => (key) => String(key) },
		slots: {
			inject: (name, register) => { slots.push(name); register(); },
			register: () => ({ dispose() {} }),
		},
		remote: {},
		"remote.credentials": { describe: async () => ({ ok: true, value: {} }) },
		configForms: { get: () => ({ getSnapshot: () => ({ value: {} }), set: () => true }) },
	});
	try {
		assert.deepEqual(slots, ["plugins.bundle.config"]);
	} finally {
		delete globalThis.window;
		await mounted.dispose();
	}
});

test("面板刷新成功后清理滞留的 loadFailed 错误，且开关具备保存防重入与卸载取消保护", async () => {
	const source = await readFile(new URL("client/index.js", root), "utf8");
	assert.match(source, /current\.status === t\("loadFailed"\)/u, "刷新成功应清理旧的 loadFailed 错误提示");
	assert.match(source, /togglingBilling/u, "计费开关应有保存期防重入状态");
	assert.match(source, /togglingDebug/u, "调试开关应有保存期防重入状态");
	assert.match(source, /return \(\) => \{ cancelled = true; \};/u, "卸载时应取消未完成的刷新写回");
});

test("GitHub 顶部更新入口：支持 force 刷新、标题徽标、原生 Modal 确认/重试、result.application 与 SemVer 2.0 比较", async () => {
	const source = await readFile(new URL("client/index.js", root), "utf8");
	const slots = [];
	let cursor = 0;
	let effects = [];
	const statefulReact = {
		Fragment: "Fragment",
		createElement: (...args) => ({ args }),
		useSyncExternalStore: (_subscribe, read) => read(),
		useState: (initial) => {
			const index = cursor++;
			if (!(index in slots)) slots[index] = initial;
			const set = (next) => { slots[index] = typeof next === "function" ? next(slots[index]) : next; };
			return [slots[index], set];
		},
		useEffect: (callback) => { effects.push(callback); },
		useCallback: (fn) => fn,
	};
	const Modal = function Modal() {};
	const Tag = function Tag() {};
	const StateDot = function StateDot() {};
	const fakePrimitives = {
		Button: "Button",
		Modal,
		Tag,
		StateDot,
	};
	let bundle;
	globalThis.window = { __ModuleLoader__: { load: (entry) => {
		bundle = entry.factory((name) => {
			if (name === "react") return statefulReact;
			if (name === "@deepseek-ai/dsh-client-ui-primitives") return fakePrimitives;
			throw new Error("unexpected module: " + name);
		});
	} } };
	new Function(source)();

	let actionsComponent;
	let actionsInjected;
	let badgeComponent;
	let badgeInjected;
	let updateResult = { ok: true, value: { result: { application: "failed", error: { diagnostic: "bundle locked" } } } };
	const updateCalls = [];
	const mounted = await mount(bundle, {
		locale: { register: () => {}, bind: () => (key) => String(key) },
		slots: {
			inject: (_name, register) => { register(); },
			register: (definition, component) => {
				if (definition.name === "plugins.detail.actions") {
					actionsComponent = component;
					actionsInjected = definition.inject();
				} else if (definition.name === "plugins.detail.badge") {
					badgeComponent = component;
					badgeInjected = definition.inject();
				}
				return { dispose() {} };
			},
		},
		remote: {},
		"remote.credentials": { describe: async () => ({ ok: true, value: {} }) },
		"remote.pluginManager": {
			updateBundle: async (name, version, options) => {
				updateCalls.push([name, version, options]);
				return updateResult;
			},
		},
		configForms: { get: () => ({ getSnapshot: () => ({ value: {} }), set: () => true }) },
	});

	const origFetch = globalThis.fetch;
	const fetched = [];
	let fetchMode = "error";
	const sha = "a".repeat(40);
	globalThis.fetch = async (url) => {
		fetched.push(String(url));
		if (fetchMode === "stale") {
			return { ok: true, status: 200, json: async () => ({ repository: "Luca4Don3/dsh-web-search", version: "0.11.25", installed: "0.11.25", running: "0.11.24", commit: sha, spec: "github:Luca4Don3/dsh-web-search#" + sha, commitUrl: "https://github.com/Luca4Don3/dsh-web-search/commit/" + sha }) };
		}
		if (fetchMode === "error") {
			return { ok: false, status: 502, json: async () => ({ error: "GitHub API 限流，请稍后再试" }) };
		}
		return {
			ok: true,
			status: 200,
			json: async () => ({
				repository: "Luca4Don3/dsh-web-search",
				version: "0.11.24",
				installed: "0.11.23",
				commit: sha,
				spec: `github:Luca4Don3/dsh-web-search#${sha}`,
				commitUrl: `https://github.com/Luca4Don3/dsh-web-search/commit/${sha}`,
				commitMessage: "feat(dsh): align update button with native style",
				publishedAt: "2026-12-24T05:00:00Z",
				checkedAt: "2026-12-24T05:10:00Z",
			}),
		};
	};

	const findAll = (node, pred, out = []) => {
		if (!node || typeof node !== "object") return out;
		if (Array.isArray(node)) { for (const item of node) findAll(item, pred, out); return out; }
		const [type, props, ...children] = node.args ?? [];
		if (type !== undefined && pred({ type, props, children })) out.push({ type, props, children });
		if (props?.footer !== undefined) findAll(props.footer, pred, out);
		findAll(children, pred, out);
		return out;
	};
	const textOf = (node) => {
		if (typeof node === "string" || typeof node === "number") return String(node);
		if (Array.isArray(node)) return node.map(textOf).join("");
		if (!node || typeof node !== "object") return "";
		const [, props, ...children] = node.args ?? [];
		return [props?.footer, ...children].map(textOf).join("");
	};

	try {
		const subject = { kind: "bundle", pkg: { name: "dsh-web-search", version: "0.11.23" } };
		const render = () => {
			cursor = 0;
			effects = [];
			return actionsComponent({
				t: (key) => key,
				subject,
				...actionsInjected,
			});
		};
		const renderBadge = () => badgeComponent({
			t: (key) => key,
			subject,
			...badgeInjected,
		});

		// 初始检查失败：顶部操作区透出服务端 502 错误信息，不显示可更新徽标。
		render();
		for (const fn of effects) fn();
		await new Promise((r) => setTimeout(r, 0));
		assert.deepEqual(fetched, ["/web-search/github-update"]);
		assert.equal(renderBadge(), null);
		const errNote = findAll(render(), (n) => n.props?.className === "ws-ghu-note")[0];
		assert.equal(errNote.props["data-tone"], "error");
		assert.match(textOf({ args: ["span", {}, ...errNote.children] }), /GitHub API 限流/u);

		// 手动检查带上 ?force=1，发现新版本后标题旁出现原生 Tag 徽标、顶部出现主升级按钮。
		fetchMode = "ok";
		findAll(render(), (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "checkUpdate")[0].props.onClick();
		await new Promise((r) => setTimeout(r, 0));
		assert.equal(fetched[1], "/web-search/github-update?force=1");
		const badgeNode = renderBadge();
		assert.equal(badgeNode.args[0], Tag);
		assert.equal(badgeNode.args[1].tone, "info");
		assert.equal(textOf(badgeNode), "updateBadgeAvailable");
		const availTree = render();
		const updateBtn = findAll(availTree, (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "updateNow")[0];
		assert.equal(updateBtn.props.variant, "primary");
		assert.equal(updateBtn.props.size, "md");

		// 点击升级弹出原生 Modal，展示版本对比、提交摘要与主确认按钮。
		updateBtn.props.onClick();
		const confirmTree = render();
		const modalNode = findAll(confirmTree, (n) => n.type === Modal)[0];
		assert.ok(modalNode, "应使用原生 Modal 展示更新确认对话框");
		assert.equal(modalNode.props.open, true);
		assert.match(textOf(confirmTree), /v0\.11\.23/u);
		assert.match(textOf(confirmTree), /v0\.11\.24/u);
		assert.match(textOf(confirmTree), /feat\(dsh\): align update button with native style/u);

		// 更新失败时在 Modal 中展示宿主返回的具体 diagnostic 与重试按钮。
		findAll(confirmTree, (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "confirmUpdate")[0].props.onClick();
		await new Promise((r) => setTimeout(r, 0));
		const failTree = render();
		const failOutcome = findAll(failTree, (n) => n.props?.className === "ws-ghu-outcome")[0];
		assert.equal(failOutcome.props["data-tone"], "error");
		assert.match(textOf({ args: ["div", {}, ...failOutcome.children] }), /bundle locked/u);

		// 点击重试进入 running（展示 StateDot 与 updateBusyHint），收到 restart-required 后展示 warn 结果并隐藏徽标与升级按钮。
		updateResult = { ok: true, value: { result: { application: "restart-required" } } };
		findAll(failTree, (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "updateRetry")[0].props.onClick();
		const busyTree = render();
		assert.equal(findAll(busyTree, (n) => n.type === StateDot && n.props?.state === "ongoing").length, 1);
		assert.match(textOf(busyTree), /updateBusyHint/u);
		await new Promise((r) => setTimeout(r, 0));
		assert.equal(updateCalls.length, 2);
		const doneTree = render();
		assert.equal(renderBadge(), null);
		assert.equal(findAll(doneTree, (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "updateNow").length, 0);
		const warnOutcome = findAll(doneTree, (n) => n.props?.className === "ws-ghu-outcome")[0];
		assert.equal(warnOutcome.props["data-tone"], "warn");
		assert.match(textOf({ args: ["div", {}, ...warnOutcome.children] }), /updateRestartRequired/u);
		// 关闭 Modal。
		findAll(doneTree, (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "updateFinish")[0].props.onClick();
		assert.equal(findAll(render(), (n) => n.type === Modal).length, 0);

		// 磁盘已装到 main 的版本、但运行中的宿主仍是旧版本：不显示升级按钮，提示重启 DSH 生效。
		fetchMode = "stale";
		findAll(render(), (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "checkUpdate")[0].props.onClick();
		await new Promise((r) => setTimeout(r, 0));
		const staleTree = render();
		assert.equal(findAll(staleTree, (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "updateNow").length, 0);
		assert.equal(renderBadge(), null);
		const staleNote = findAll(staleTree, (n) => n.props?.className === "ws-ghu-note" && n.props["data-tone"] === "warn")[0];
		assert.ok(staleNote, "应提示重启 DSH 后生效");
		assert.match(textOf({ args: ["span", {}, ...staleNote.children] }), /updateRestartPending/u);

		// 预发布版本号按 SemVer 数值段比较（rc.10 > rc.2，不能按字典序误判）。
		globalThis.fetch = async () => ({
			ok: true,
			status: 200,
			json: async () => ({
				repository: "Luca4Don3/dsh-web-search",
				version: "0.11.24-rc.10",
				installed: "0.11.24-rc.2",
				commit: sha,
				spec: `github:Luca4Don3/dsh-web-search#${sha}`,
				commitUrl: `https://github.com/Luca4Don3/dsh-web-search/commit/${sha}`,
			}),
		});
		findAll(render(), (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "checkUpdate")[0].props.onClick();
		await new Promise((r) => setTimeout(r, 0));
		assert.equal(findAll(render(), (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "updateNow").length, 1);
		assert.equal(textOf(renderBadge()), "updateBadgeAvailable");
	} finally {
		globalThis.fetch = origFetch;
		delete globalThis.window;
		await mounted.dispose();
	}
});

test("缺少 Modal/Tag/StateDot 原语时降级渲染自定义标签与弹窗", async () => {
	const source = await readFile(new URL("client/index.js", root), "utf8");
	let effects = [];
	const minimalReact = {
		Fragment: "Fragment",
		createElement: (...args) => ({ args }),
		useSyncExternalStore: (_subscribe, read) => read(),
		useState: (initial) => [initial, () => {}],
		useEffect: (callback) => { effects.push(callback); },
		useCallback: (fn) => fn,
	};
	let bundle;
	globalThis.window = { __ModuleLoader__: { load: (entry) => {
		bundle = entry.factory((name) => {
			if (name === "react") return minimalReact;
			if (name === "@deepseek-ai/dsh-client-ui-primitives") return { Button: "button" };
			throw new Error("unexpected module: " + name);
		});
	} } };
	new Function(source)();

	let actionsComponent;
	let actionsInjected;
	let badgeComponent;
	let badgeInjected;
	const mounted = await mount(bundle, {
		locale: { register: () => {}, bind: () => (key) => String(key) },
		slots: {
			inject: (_name, register) => { register(); },
			register: (definition, component) => {
				if (definition.name === "plugins.detail.actions") {
					actionsComponent = component;
					actionsInjected = definition.inject();
				} else if (definition.name === "plugins.detail.badge") {
					badgeComponent = component;
					badgeInjected = definition.inject();
				}
				return { dispose() {} };
			},
		},
		remote: {},
		"remote.credentials": { describe: async () => ({ ok: true, value: {} }) },
		"remote.pluginManager": {
			updateBundle: async () => ({ ok: true, value: { result: { application: "applied" } } }),
		},
		configForms: { get: () => ({ getSnapshot: () => ({ value: {} }), set: () => true }) },
	});

	const origFetch = globalThis.fetch;
	const sha = "b".repeat(40);
	globalThis.fetch = async () => ({
		ok: true,
		status: 200,
		json: async () => ({
			repository: "Luca4Don3/dsh-web-search",
			version: "0.11.24",
			installed: "0.11.23",
			commit: sha,
			spec: `github:Luca4Don3/dsh-web-search#${sha}`,
		}),
	});
	try {
		const subject = { kind: "bundle", pkg: { name: "dsh-web-search", version: "0.11.23" } };
		actionsComponent({ t: (k) => k, subject, ...actionsInjected });
		for (const fn of effects) fn();
		await new Promise((r) => setTimeout(r, 0));

		const badgeTree = badgeComponent({ t: (k) => k, subject, ...badgeInjected });
		assert.equal(badgeTree.args[0], "span");
		assert.equal(badgeTree.args[1].className, "ws-ghu-tag");

		actionsInjected.store.patch({ dialog: "confirm" });
		const dialogClasses = collectClasses(actionsComponent({ t: (k) => k, subject, ...actionsInjected }));
		assert.ok(dialogClasses.has("ws-ghu-fallback-mask"));
		assert.ok(dialogClasses.has("ws-ghu-fallback-card"));
	} finally {
		globalThis.fetch = origFetch;
		delete globalThis.window;
		await mounted.dispose();
	}
});

test("HMR 自更新重装挂载后读取 sessionStorage 标记、恢复插件详情页并支持失败兜底重装", async () => {
	const bundle = loadBundle(await readFile(new URL("client/index.js", root), "utf8"));
	const storage = new Map([
		["dsh-web-search:self-update", JSON.stringify({ phase: "done", to: "0.11.33", application: "applied", flash: "已更新到 v0.11.33", at: Date.now() })],
	]);
	const origSessionStorage = globalThis.sessionStorage;
	globalThis.sessionStorage = {
		getItem: (k) => storage.get(k) ?? null,
		setItem: (k, v) => { storage.set(k, String(v)); },
		removeItem: (k) => { storage.delete(k); },
	};
	const opened = [];
	const installedSpecs = [];
	let actionsInjected;
	const mounted = await mount(bundle, {
		locale: { register() {} },
		slots: {
			inject: (_name, fn) => fn(),
			register(entry) {
				if (entry.name === "plugins.detail.actions") actionsInjected = entry.inject();
				return () => {};
			},
		},
		remote: {},
		"remote.credentials": { describe: async () => ({ ok: true, value: {} }) },
		"remote.pluginManager": {
			updateBundle: async () => ({ ok: true, value: { result: { application: "applied" } } }),
			installBundle: async (spec, opts) => {
				installedSpecs.push({ spec, opts });
				return { ok: true, value: { application: "applied" } };
			},
		},
		pluginNavigation: {
			openBundle: (name) => { opened.push(name); },
		},
		configForms: { get: () => ({ getSnapshot: () => ({ value: {} }), set: () => true }) },
	});
	try {
		assert.equal(storage.has("dsh-web-search:self-update"), false, "挂载后应清除自更新标记");
		assert.equal(actionsInjected.store.getSnapshot().flash, "已更新到 v0.11.33");
		await new Promise((r) => setTimeout(r, 160));
		assert.deepEqual(opened, ["dsh-web-search"], "重装上线后应自动导航回 dsh-web-search 详情页");

		const spec = `github:Luca4Don3/dsh-web-search#${"c".repeat(40)}`;
		const res = await actionsInjected.reinstall(spec);
		assert.equal(res.ok, true);
		assert.deepEqual(installedSpecs, [{ spec, opts: { enabled: true } }]);
	} finally {
		if (origSessionStorage === undefined) delete globalThis.sessionStorage;
		else globalThis.sessionStorage = origSessionStorage;
		delete globalThis.window;
		await mounted.dispose();
	}
});

/** 把面板组件渲染成类名树；只模拟 React 的四个 hook。 */
function renderPanel(component, injected) {
	const tree = component({ t: (key) => (typeof key === "string" ? key : "…"), ...injected });
	return tree;
}

/** 深度收集元素树里的 className。 */
function collectClasses(node, out = new Set()) {
	if (node === null || node === undefined) return out;
	if (Array.isArray(node)) { for (const item of node) collectClasses(item, out); return out; }
	if (typeof node === "object") {
		const [type, props, ...children] = node.args ?? [];
		if (props && typeof props.className === "string") out.add(props.className);
		// 子节点是位置参数：先展开显式 children，再展开 args[2..]。
		if (props?.children !== undefined) collectClasses(props.children, out);
		collectClasses(children, out);
		if (type === undefined) collectClasses(Object.values(node), out);
	}
	return out;
}
