/** volatile 计费开关：运行时热更新、插件页写回后的读取语义。 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { createPlugin, readFlag } from "../lib/index.js";
import { tempDir } from "./helpers/temp.mjs";

async function directory() {
  return tempDir(join(process.cwd(), ".temp/state"), "test-");
}

const json = (body) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const exaBody = () => json({ results: [{ title: "Exa", url: "https://exa.example/page", highlights: ["摘要"] }] });

/** 最小宿主：记录注册与请求，凭据由 resolveKey 注入。 */
function host(seen) {
  const providers = new Map();
  const ctx = {
    web: {
      registerSearchProvider(provider) { providers.set("search", provider); return () => {}; },
      registerFetchProvider(provider) { providers.set("fetch", provider); return () => {}; },
      config: { searchProvider: { get: () => "free-first" }, fetchProvider: { get: () => "local-first" } },
    },
    logger: { info() {}, warn() {} },
    effect() {},
    get: () => undefined,
  };
  const fetch = async (url) => {
    seen.push(String(url));
    return String(url).includes("api.exa.ai") ? exaBody() : new Response("offline", { status: 503 });
  };
  return { ctx, providers, fetch };
}

test("readFlag 同时接受裸布尔与 volatile 可观察值", () => {
	assert.equal(readFlag(true), true);
	assert.equal(readFlag(false), false);
	assert.equal(readFlag(undefined), false);
	assert.equal(readFlag({ get: () => true }), true);
	assert.equal(readFlag({ get: () => false }), false);
	assert.equal(readFlag({ get: () => "yes" }), false);
	assert.equal(readFlag({}), false);
});

test("volatile 开关关闭时不读取密钥、不发密钥请求", async () => {
	const seen = [];
	let reads = 0;
	const { ctx, providers, fetch } = host(seen);
	createPlugin({ env: {}, fetch, resolveKey: async () => { reads += 1; return "exa-key"; } })
		.apply(ctx, { stateDirectory: await directory(), retries: 0, timeoutMs: 400, allowBillable: { get: () => false } });
	await assert.rejects(providers.get("search").search({ query: "关闭" }));
	assert.equal(reads, 0);
	assert.equal(seen.some((url) => url.includes("api.exa.ai")), false);
});

test("volatile 调试开关打开后立即产出计时日志，无需重载插件", async () => {
	const seen = [];
	const dir = await directory();
	let flag = false;
	const { ctx, providers, fetch } = host(seen);
	createPlugin({ env: {}, fetch })
		.apply(ctx, { stateDirectory: dir, retries: 0, timeoutMs: 400, debugTiming: { get: () => flag } });
	await providers.get("search").search({ query: "关闭" }).catch(() => undefined);
	await assert.rejects(readFile(join(dir, "timing.log"), "utf8"), "关闭时不得创建计时文件");
	flag = true;
	await providers.get("search").search({ query: "打开" }).catch(() => undefined);
	const log = await readFile(join(dir, "timing.log"), "utf8");
	assert.match(log, /\[dsh-web-search\] run=\d+ .* exa\/free/u);
});

test("volatile 开关打开后密钥通道立即生效，无需重建引擎", async () => {
	const seen = [];
	const { ctx, providers, fetch } = host(seen);
	let flag = false;
	createPlugin({ env: {}, fetch, resolveKey: async (provider) => provider === "exa" ? "exa-key" : undefined })
		.apply(ctx, { stateDirectory: await directory(), retries: 0, timeoutMs: 400, allowBillable: { get: () => flag } });
	assert.equal(await providers.get("search").search({ query: "关闭" }).then(() => true, () => false), false);
	const before = seen.length;
	flag = true;
	const result = await providers.get("search").search({ query: "打开" });
	assert.equal(result.sources.length, 1);
	assert.equal(seen.slice(before).some((url) => url.includes("api.exa.ai")), true);
});

test("最小上下文缺少 inject 时仍必须注册卸载生命周期回调", async () => {
	const unregistered = [];
	const cleanups = [];
	const ctx = {
		web: {
			registerSearchProvider() { return () => unregistered.push("search"); },
			registerFetchProvider() { return () => unregistered.push("fetch"); },
		},
		logger: { info() {}, warn() {} },
		effect(fn, label) { cleanups.push({ fn, label }); },
		get: () => undefined,
	};
	createPlugin({ env: {}, fetch: async () => exaBody() })
		.apply(ctx, { stateDirectory: await directory(), retries: 0, timeoutMs: 400 });
	const lifecycle = cleanups.find((item) => item.label === "web-search.lifecycle");
	assert.ok(lifecycle !== undefined, "缺少 ctx.inject 时仍应注册 web-search.lifecycle");
	const dispose = lifecycle.fn();
	await dispose();
	assert.deepEqual(unregistered, ["search", "fetch"]);
});
