/** 对冲式并发：平时只跑一条，慢了才复制，先到者胜出。 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSearchEngine } from "../lib/search/index.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Exa 匿名 MCP 的成功响应（正文里带 URL 行）。 */
function mcpOk() {
	return new Response(JSON.stringify({
		result: { content: [{ type: "text", text: "标题\nURL: https://example.test" }] },
	}), { status: 200, headers: { "content-type": "application/json" } });
}

/** Tavily 的成功响应。 */
function tavilyOk() {
	return new Response(JSON.stringify({
		results: [{ url: "https://tavily.example/a", title: "T", content: "摘要" }],
	}), { status: 200, headers: { "content-type": "application/json" } });
}

async function withEngine(options, deps, run) {
	const dir = await mkdtemp(join(tmpdir(), "hedge-"));
	const engine = createSearchEngine({ stateDirectory: dir, retries: 0, ...options }, {
		fetch: deps.fetch,
		resolveKey: async () => "test-key",
		env: {},
	});
	try {
		return await run(engine);
	} finally {
		await engine.dispose();
		await rm(dir, { recursive: true, force: true });
	}
}

test("第一条很快返回时不会复制请求", async () => {
	const started = [];
	await withEngine({ allowBillable: false, anonymousHedgeDelayMs: 40 }, {
		fetch: async (input) => {
			const url = String(input?.url ?? input);
			started.push(url);
			return mcpOk();
		},
	}, async (engine) => {
		const result = await engine.searchAnnotated({ query: "x" });
		assert.equal(result.channel, "free");
		// 对冲只在「慢」的时候发生：快通道不应该引来第二条请求。
		assert.equal(started.length, 1);
	});
});

test("第一条变慢后才复制到下一个候选，先返回者胜出", async () => {
	const started = [];
	await withEngine({ allowBillable: false, anonymousHedgeDelayMs: 40 }, {
		fetch: async (input) => {
			const url = String(input?.url ?? input);
			started.push(url);
			if (url.includes("mcp.exa.ai")) {
				await sleep(400);
				return new Response("rate limited", { status: 429 });
			}
			await sleep(5);
			return tavilyOk();
		},
	}, async (engine) => {
		const begin = Date.now();
		const result = await engine.searchAnnotated({ query: "x" });
		const elapsed = Date.now() - begin;
		assert.equal(result.backend, "tavily");
		// 慢通道要 400ms；对冲生效的话这里应该远早于它。
		assert.ok(elapsed < 300, `仍在等慢通道：${elapsed}ms`);
		assert.ok(started.length >= 2);
	});
});

test("失败会立即补位，不需要等对冲定时器", async () => {
	const started = [];
	await withEngine({ allowBillable: false, anonymousHedgeDelayMs: 10_000 }, {
		fetch: async (input) => {
			const url = String(input?.url ?? input);
			started.push(url);
			if (url.includes("mcp.exa.ai")) return new Response("boom", { status: 500 });
			return tavilyOk();
		},
	}, async (engine) => {
		const begin = Date.now();
		const result = await engine.searchAnnotated({ query: "x" });
		const elapsed = Date.now() - begin;
		assert.equal(result.backend, "tavily");
		// 对冲延迟被设成 10s，若还走定时器就会超时；这里证明失败是即时补位的。
		assert.ok(elapsed < 1_000, `补位没有立即发生：${elapsed}ms`);
	});
});

test("匿名全部失败后才进入计费通道", async () => {
	const started = [];
	await withEngine({ allowBillable: true, anonymousHedgeDelayMs: 20 }, {
		fetch: async (input) => {
			const url = String(input?.url ?? input);
			started.push(url);
			if (url.includes("api.exa.ai")) {
				return new Response(JSON.stringify({
					results: [{ url: "https://example.com/a", title: "A", highlights: ["摘要"] }],
				}), { status: 200, headers: { "content-type": "application/json" } });
			}
			return new Response("boom", { status: 500 });
		},
	}, async (engine) => {
		const result = await engine.searchAnnotated({ query: "x" });
		assert.equal(result.channel, "key");
		const billableAt = started.findIndex((url) => url.includes("api.exa.ai"));
		const lastAnonymousAt = started.map((url) => url.includes("api.exa.ai")).lastIndexOf(false);
		assert.ok(billableAt > lastAnonymousAt);
	});
});

test("显式串行时峰值只有一条在途请求", async () => {
	let inflight = 0;
	let peak = 0;
	await withEngine({ allowBillable: false, anonymousHedge: false, anonymousConcurrency: 1 }, {
		fetch: async (input) => {
			const url = String(input?.url ?? input);
			if (url.includes("mcp.exa.ai")) {
				inflight += 1;
				peak = Math.max(peak, inflight);
				await sleep(5);
				inflight -= 1;
			}
			return new Response("boom", { status: 500 });
		},
	}, async (engine) => {
		await assert.rejects(() => engine.searchDetailed({ query: "x" }));
		assert.equal(peak, 1);
	});
});
