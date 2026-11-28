/** 匿名阶段并发探测：可选开启，第一个成功即胜出，计费必须等匿名全灭。 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSearchEngine } from "../lib/search/index.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Exa REST 成功响应（密钥通道用）。 */
function exaOk() {
	return new Response(JSON.stringify({
		results: [{ url: "https://example.com/a", title: "A", highlights: ["摘要"] }],
	}), { status: 200, headers: { "content-type": "application/json" } });
}

async function withEngine(options, deps, run) {
	const dir = await mkdtemp(join(tmpdir(), "anon-conc-"));
	const engine = createSearchEngine({ stateDirectory: dir, retries: 0, ...options }, {
		fetch: deps.fetch,
		resolveKey: async () => "test-key",
		env: {},
	});
	try {
		return await run(engine, dir);
	} finally {
		await engine.dispose();
		await rm(dir, { recursive: true, force: true });
	}
}

test("并发开启时匿名通道同时起跑，先成功者胜出", async () => {
	const started = [];
	await withEngine({ allowBillable: false, anonymousConcurrency: 2 }, {
		fetch: async (input) => {
			const url = String(input?.url ?? input);
			started.push(url);
			if (url.includes("mcp.exa.ai")) {
				await sleep(60);
				// Exa 匿名 MCP 的正文：这里只关心「它是不是最快返回的那个以外的另一个」。
				return new Response("rate limited", { status: 429, headers: { "retry-after": "60" } });
			}
			await sleep(5);
			return new Response("boom", { status: 500 });
		},
	}, async (engine) => {
		await assert.rejects(() => engine.searchDetailed({ query: "x" }));
		// 关键：慢通道还在路上时，第二个通道就已经起跑了。
		assert.ok(started.length >= 2, `并发未生效，只起跑了 ${started.length} 个`);
		assert.ok(started.some((url) => url.includes("mcp.exa.ai")));
	});
});

test("并发时先成功的结果立即返回，不等待较慢的通道", async () => {
	await withEngine({ allowBillable: false, anonymousConcurrency: 3 }, {
		fetch: async (input) => {
			const url = String(input?.url ?? input);
			if (url.includes("mcp.exa.ai")) {
				// Exa 匿名 MCP 立刻成功，另一条通道要 400ms 才失败。
				return new Response(JSON.stringify({
					result: { content: [{ type: "text", text: "标题\nURL: https://example.test" }] },
				}), { status: 200, headers: { "content-type": "application/json" } });
			}
			await sleep(400);
			return new Response("boom", { status: 500 });
		},
	}, async (engine) => {
		const begin = Date.now();
		const result = await engine.searchAnnotated({ query: "x" });
		const elapsed = Date.now() - begin;
		assert.equal(result.channel, "free");
		assert.ok(elapsed < 300, `仍在等待慢通道：${elapsed}ms`);
	});
});

test("匿名全部失败后才进入计费通道", async () => {
	const started = [];
	await withEngine({ allowBillable: true, anonymousConcurrency: 3, exaMonthlyBudgetUsd: 10, exaDailyBudgetUsd: 1 }, {
		fetch: async (input) => {
			const url = String(input?.url ?? input);
			started.push(url);
			if (url.includes("api.exa.ai")) return exaOk();
			await sleep(2);
			return new Response("boom", { status: 500 });
		},
	}, async (engine) => {
		const result = await engine.searchAnnotated({ query: "x" });
		assert.equal(result.channel, "key");
		assert.equal(result.backend, "exa");
		// 计费请求必须排在所有匿名请求之后。
		const billableAt = started.findIndex((url) => url.includes("api.exa.ai"));
		const anonymousAt = started.findIndex((url) => !url.includes("api.exa.ai"));
		assert.ok(billableAt > anonymousAt);
	});
});

test("串行（默认）时一次只有一个匿名请求在路上", async () => {
	let inflight = 0;
	let peak = 0;
	await withEngine({ allowBillable: false }, {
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
