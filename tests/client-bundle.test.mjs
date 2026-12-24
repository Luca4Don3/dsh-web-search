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
		createElement: (...args) => ({ args }),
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
		for (const key of ["title", "description", "keyLabel", "keyHint", "configured", "unset", "readonly", "billingTitle", "billingHint", "budgetTitle", "budgetTodayTitle", "budgetEmpty", "save", "clear", "clearCooldown", "saving", "saved", "cleared", "empty", "saveFailed", "clearFailed", "billingFailed", "loadFailed", "cooldownFailed", "footnote", "updateTitle", "updateDesc", "checkUpdate", "updateNow", "updateUnavailable", "updateHint", "confirmUpdate", "cancel", "updating", "updateApplied", "updateRestartRequired", "updateInstalled"]) {
			assert.equal(typeof calls.locale[0][1].zh[key], "string", key);
			assert.equal(typeof calls.locale[0][1].en[key], "string", key);
		}
		// 额度文案是函数：调用时必须给出可直接展示的中文/英文句子。
		assert.equal(calls.locale[0][1].zh.budgetRemaining("$9.88"), "剩余 $9.88");
		assert.equal(calls.locale[0][1].en.budgetRemaining("$9.88"), "$9.88 left");
		assert.equal(calls.locale[0][1].zh.budgetTodayUsage("$0.02", "$1.00"), "今日已用 $0.02 / $1.00");
		assert.equal(calls.locale[0][1].zh.updateConfirm("0.11.19"), "确认更新到 0.11.19？更新会短暂停止并重新加载插件。");
		assert.equal(calls.slots.length, 2);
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
		assert.equal(calls.slots[1][0], "plugins.detail.section");
		calls.slots[1][1]();
		assert.equal(registered.name, "plugins.detail.section");
		assert.equal(registered.id, "web-search-github-update");
		assert.equal(registered.locale, "dsh-web-search.settings");
		const section = registered.inject();
		assert.equal(typeof section.applyUpdate, "function");
		const answer = await section.applyUpdate("0.11.19", "github:Luca4Don3/dsh-web-search#c9988bb0d9bc138805935f195c425c9eb46be71d");
		assert.equal(answer.ok, true);
		assert.deepEqual(calls.update, ["dsh-web-search", "0.11.19", { spec: "github:Luca4Don3/dsh-web-search#c9988bb0d9bc138805935f195c425c9eb46be71d" }]);
		// 更新区域只出现在 dsh-web-search 的 bundle 详情页，不是全局 Plugins 页。
		const detail = renderPanel(registeredComponent, {
			subject: { kind: "bundle", pkg: { name: "dsh-web-search" } },
			applyUpdate: section.applyUpdate,
			log: () => {},
		});
		const detailClasses = collectClasses(detail);
		for (const expected of ["ws-section", "ws-title", "ws-desc", "ws-panel", "ws-actions"]) {
			assert.ok(detailClasses.has(expected), `详情页更新区域缺少结构类：${expected}`);
		}
		assert.equal(renderPanel(registeredComponent, {
			subject: { kind: "bundle", pkg: { name: "another-plugin" } },
			applyUpdate: section.applyUpdate,
			log: () => {},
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

test("GitHub 更新卡片：支持 force 刷新、确认抽屉、result.application 解析与错误详情展示", async () => {
	const source = await readFile(new URL("client/index.js", root), "utf8");
	const slots = [];
	let cursor = 0;
	let effects = [];
	const statefulReact = {
		createElement: (...args) => ({ args }),
		useState: (initial) => {
			const index = cursor++;
			if (!(index in slots)) slots[index] = initial;
			const set = (next) => { slots[index] = typeof next === "function" ? next(slots[index]) : next; };
			return [slots[index], set];
		},
		useEffect: (callback) => { effects.push(callback); },
		useCallback: (fn) => fn,
	};
	const fakePrimitives = new Proxy({}, {
		get: (_target, name) => String(name),
	});
	let bundle;
	globalThis.window = { __ModuleLoader__: { load: (entry) => {
		bundle = entry.factory((name) => {
			if (name === "react") return statefulReact;
			if (name === "@deepseek-ai/dsh-client-ui-primitives") return fakePrimitives;
			throw new Error("unexpected module: " + name);
		});
	} } };
	new Function(source)();

	let detailComponent;
	let detailInjected;
	let updateResult = { ok: true, value: { result: { application: "failed", error: { diagnostic: "bundle locked" } } } };
	const updateCalls = [];
	const mounted = await mount(bundle, {
		locale: { register: () => {}, bind: () => (key) => String(key) },
		slots: {
			inject: (_name, register) => { register(); },
			register: (definition, component) => {
				if (definition.name === "plugins.detail.section") {
					detailComponent = component;
					detailInjected = definition.inject();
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
		if (fetchMode === "error") {
			return { ok: false, status: 502, json: async () => ({ error: "GitHub API 限流，请稍后再试" }) };
		}
		return {
			ok: true,
			status: 200,
			json: async () => ({
				repository: "Luca4Don3/dsh-web-search",
				version: "0.11.20",
				installed: "0.11.19",
				commit: sha,
				spec: `github:Luca4Don3/dsh-web-search#${sha}`,
				commitUrl: `https://github.com/Luca4Don3/dsh-web-search/commit/${sha}`,
				commitMessage: "feat(dsh): redesign update UI",
				publishedAt: "2026-12-22T06:00:00Z",
				checkedAt: "2026-12-22T07:00:00Z",
			}),
		};
	};

	const findAll = (node, pred, out = []) => {
		if (!node || typeof node !== "object") return out;
		if (Array.isArray(node)) { for (const item of node) findAll(item, pred, out); return out; }
		const [type, props, ...children] = node.args ?? [];
		if (type !== undefined && pred({ type, props, children })) out.push({ type, props, children });
		findAll(children, pred, out);
		return out;
	};
	const textOf = (node) => {
		if (typeof node === "string" || typeof node === "number") return String(node);
		if (Array.isArray(node)) return node.map(textOf).join("");
		if (!node || typeof node !== "object") return "";
		const [, , ...children] = node.args ?? [];
		return children.map(textOf).join("");
	};

	try {
		const render = () => {
			cursor = 0;
			effects = [];
			return detailComponent({
				t: (key) => key,
				subject: { kind: "bundle", pkg: { name: "dsh-web-search" } },
				...detailInjected,
			});
		};

		// 初始检查失败：透出服务端 502 错误信息。
		render();
		for (const fn of effects) fn();
		await new Promise((r) => setTimeout(r, 0));
		assert.deepEqual(fetched, ["/web-search/github-update"]);
		const errBanner = findAll(render(), (n) => n.props?.className === "ws-ghu-banner")[0];
		assert.equal(errBanner.props["data-tone"], "error");
		assert.match(textOf({ args: ["div", {}, ...errBanner.children] }), /GitHub API 限流/u);

		// 手动检查带上 ?force=1，发现新版本并展示提交摘要与主操作按钮。
		fetchMode = "ok";
		findAll(render(), (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "checkUpdate")[0].props.onClick();
		await new Promise((r) => setTimeout(r, 0));
		assert.equal(fetched[1], "/web-search/github-update?force=1");
		const availTree = render();
		const updateBtn = findAll(availTree, (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "updateNow")[0];
		assert.equal(updateBtn.props.variant, "primary");

		// 更新失败时展示宿主返回的具体 diagnostic。
		updateBtn.props.onClick();
		findAll(render(), (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "confirmUpdate")[0].props.onClick();
		await new Promise((r) => setTimeout(r, 0));
		const failBanner = findAll(render(), (n) => n.props?.className === "ws-ghu-banner")[0];
		assert.equal(failBanner.props["data-tone"], "error");
		assert.match(textOf({ args: ["div", {}, ...failBanner.children] }), /bundle locked/u);

		// 重试热更新成功（result.application = applied）：更新中展示 updateBusyHint，完成后更新 installed 并隐藏立即更新按钮。
		updateResult = { ok: true, value: { result: { application: "applied" } } };
		findAll(render(), (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "updateNow")[0].props.onClick();
		findAll(render(), (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "confirmUpdate")[0].props.onClick();
		const busyTree = render();
		assert.equal(findAll(busyTree, (n) => n.props?.className === "ws-ghu-foot-meta" && textOf({ args: ["s", {}, ...n.children] }) === "updateBusyHint").length, 1);
		await new Promise((r) => setTimeout(r, 0));
		assert.equal(updateCalls.length, 2);
		const doneTree = render();
		assert.equal(findAll(doneTree, (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "updateNow").length, 0);
		const okBanner = findAll(doneTree, (n) => n.props?.className === "ws-ghu-banner")[0];
		assert.equal(okBanner.props["data-tone"], "ok");

		// 预发布版本号按 SemVer 数值段比较（rc.10 > rc.2，不能按字典序误判）。
		globalThis.fetch = async () => ({
			ok: true,
			status: 200,
			json: async () => ({
				repository: "Luca4Don3/dsh-web-search",
				version: "0.11.23-rc.10",
				installed: "0.11.23-rc.2",
				commit: sha,
				spec: `github:Luca4Don3/dsh-web-search#${sha}`,
				commitUrl: `https://github.com/Luca4Don3/dsh-web-search/commit/${sha}`,
			}),
		});
		findAll(render(), (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "checkUpdate")[0].props.onClick();
		await new Promise((r) => setTimeout(r, 0));
		assert.equal(findAll(render(), (n) => n.type === "Button" && textOf({ args: ["b", {}, ...n.children] }) === "updateNow").length, 1);
	} finally {
		globalThis.fetch = origFetch;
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
