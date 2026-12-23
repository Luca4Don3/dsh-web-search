/** 真实官方 WebServer 上的路由契约：插件必须在宿主 webServer 上注册预算、更新检查与清冷却三条路由。 */
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Context } from "@deepseek-ai/cordis";
import WebRuntime from "@deepseek-ai/dsh-web";
import WebServer from "@deepseek-ai/dsh-host-webserver";
import { createPlugin } from "./lib/index.js";

const pinned = { searchProvider: "free-first", fetchProvider: "local-first" };
const ROUTES = ["/web-search/exa-budget", "/web-search/github-update", "/web-search/clear-cooldown"];
const hit = "Title: 匿名文档\nURL: https://example.test/docs\nHighlights:\n离线摘要";
const reply = () => new Response(JSON.stringify({ result: { content: [{ type: "text", text: hit }] } }));

async function mount() {
	const ctx = new Context();
	await ctx.plugin(WebRuntime, pinned);
	await ctx.plugin(WebServer, { host: "127.0.0.1", port: 0 });
	const stateDirectory = await mkdtemp(join(tmpdir(), "web-contract-routes-"));
	await ctx.plugin(createPlugin({ env: {}, fetch: async () => reply(), resolveKey: async () => { assert.fail("匿名模式不得读取凭据"); } }), { stateDirectory, retries: 0 });
	const origin = ctx.webServer.getOrigin();
	// 路由挂在 ctx.inject(["webServer"]) 的回调里，等注入真正落地再断言。
	for (let attempt = 0; attempt < 200; attempt += 1) {
		const probe = await ctx.webServer.readResource(new Request(origin + ROUTES[0]), undefined);
		if (probe.status !== 404) return { ctx, origin };
		await new Promise((resolve) => setTimeout(resolve, 10));
	}
	throw new Error("插件未在 2 秒内注册 /web-search/exa-budget");
}

test("三条路由注册在真实 webServer 上：预算可进程内读取，handler 路由沿用默认 auth 而非 404，未知路径 404", async () => {
	const { ctx, origin } = await mount();
	try {
		// 1) resource 路由：readResource 不检查 Cookie/Host/Origin，401/403/503 之外必须直接读到响应。
		const budget = await ctx.webServer.readResource(new Request(origin + "/web-search/exa-budget"), undefined);
		assert.equal(budget.status, 200);
		assert.match(budget.headers.get("content-type") ?? "", /application\/json/u);
		assert.equal(budget.headers.get("cache-control"), "no-store");
		// 2) handler 路由：没有认证提供方时宿主对 required 路由返回 503，证明路由存在而不是落到 404。
		for (const path of ["/web-search/github-update", "/web-search/clear-cooldown"]) {
			const response = await fetch(origin + path);
			assert.equal(response.status, 503, `${path} 应由宿主 auth 拦截（503），而不是未注册（404）`);
			await response.body?.cancel();
		}
		// 3) 未注册路径仍然 404：说明上面的 503 来自路由匹配而不是兜底。
		const missing = await fetch(origin + "/web-search/not-a-route");
		assert.equal(missing.status, 404);
		await missing.body?.cancel();
		// 4) 三个 (kind, path) 都已占用：重复注册必须抛错，这条不依赖 auth 语义。
		for (const path of ROUTES) {
			assert.throws(() => ctx.webServer.register({ kind: "exact", path, resource: () => new Response("") }), path);
		}
	} finally {
		await ctx.fiber.dispose();
	}
});
