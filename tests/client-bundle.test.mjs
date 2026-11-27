/** DSH 客户端 bundle 的结构校验：manifest、模块注册与面板注入契约。 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("manifest 声明 web 客户端并导出 ./client", async () => {
	const pkg = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
	assert.equal(pkg.dsh.client.platform, "web");
	assert.ok(Array.isArray(pkg.dsh.client.inject));
	assert.equal(pkg.exports["./client"].default, "./client/index.js");
	assert.ok(pkg.files.includes("client"));
});

test("bundle 注册 plugins.bundle.config，注入凭据域与配置表单", async () => {
	const source = await readFile(new URL("client/index.js", root), "utf8");
	let registered;
	let moduleExports;
	const fakeReact = {
		createElement: (...args) => ({ args }),
		useState: (value) => [value, () => {}],
		useEffect: () => {},
		useCallback: (fn) => fn,
	};
	// primitives 只按名字返回占位构件：这里校验注册与注入契约，不渲染真实 DOM。
	const fakePrimitives = new Proxy({}, {
		get: (_target, name) => (props) => ({ args: [String(name), props] }),
	});
	globalThis.window = { __ModuleLoader__: { load: (entry) => {
		assert.equal(entry.id, "dsh-web-search");
		moduleExports = entry.factory((name) => {
			if (name === "react") return fakeReact;
			if (name === "@deepseek-ai/dsh-client-ui-primitives") return fakePrimitives;
			throw new Error("unexpected module: " + name);
		});
	} } };
	try {
		new Function(source)();
		assert.equal(typeof moduleExports.apply, "function");
		assert.deepEqual(moduleExports.inject, ["remote", "slots", "locale", "configForms"]);

		const calls = { locale: [], slots: [], configSet: [] };
		const ctx = {
			effect: (fn) => { if (typeof fn === "function") fn(); },
			locale: { register: (ns, dict) => { calls.locale.push([ns, dict]); } },
			slots: {
				inject: (name, register) => { calls.slots.push([name, register]); },
				register: (definition) => { registered = definition; return { dispose() {} }; },
			},
			remote: { credentials: {
				// 远端契约：入参是 ref 数组，返回值按 ref 建键。
				describe: async (refs) => {
					assert.ok(Array.isArray(refs), "describe 必须收到 ref 数组");
					calls.describeRefs = refs;
					return { ok: true, value: { [refs[0]]: { configured: true, writable: true } } };
				},
				set: async () => {},
				unset: async () => {},
			} },
			configForms: { get: (id) => ({
				getSnapshot: () => ({ value: { allowBillable: true } }),
				set: (key, value) => { calls.configSet.push([id, key, value]); return true; },
				}) },
		};
		moduleExports.apply(ctx);

		assert.equal(calls.locale.length, 1);
		assert.equal(calls.locale[0][0], "dsh-web-search.settings");
		assert.ok(calls.locale[0][1].zh.title.length > 0);
		assert.ok(calls.locale[0][1].en.title.length > 0);
		// 面板文案必须齐全，避免渲染出 undefined。
		for (const key of ["keyLabel", "configured", "unset", "billingTitle", "billingHint", "save", "clear", "footnote"]) {
			assert.equal(typeof calls.locale[0][1].zh[key], "string", key);
			assert.equal(typeof calls.locale[0][1].en[key], "string", key);
		}
		assert.equal(calls.slots.length, 1);
		assert.equal(calls.slots[0][0], "plugins.bundle.config");
		calls.slots[0][1]();
		assert.equal(registered.name, "plugins.bundle.config");
		assert.equal(registered.key, "dsh-web-search");
		assert.equal(registered.locale, "dsh-web-search.settings");

		const injected = registered.inject();
		assert.equal(typeof injected.describe, "function");
		// 契约：按 ref 建键的映射要能归一化出 configured。
		assert.deepEqual(await injected.describe(), { configured: true, writable: true });
		assert.deepEqual(calls.describeRefs, ["EXA_API_KEY"]);
		assert.equal(typeof injected.set, "function");
		assert.equal(typeof injected.unset, "function");
		assert.equal(injected.allowBillable(), true);
		await injected.setAllowBillable(false);
		assert.deepEqual(calls.configSet, [["web-search", "allowBillable", false]]);
	} finally {
		delete globalThis.window;
	}
});
