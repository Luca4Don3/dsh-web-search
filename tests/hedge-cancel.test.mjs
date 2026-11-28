/** 对冲细节：落选通道要被真正取消；默认门槛不该在常态下重复请求。 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSearchEngine } from "../lib/search/index.js";

const mcpOk = () => new Response(JSON.stringify({
	result: { content: [{ type: "text", text: "标题\nURL: https://example.test" }] },
}), { status: 200, headers: { "content-type": "application/json" } });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function withEngine(options, deps, run) {
	const dir = await mkdtemp(join(tmpdir(), "hedge2-"));
	const engine = createSearchEngine({ allowBillable: false, retries: 0, stateDirectory: dir, ...options }, {
		env: {},
		resolveKey: async () => undefined,
		...deps,
	});
	try {
		return await run(engine);
	} finally {
		await engine.dispose();
		await rm(dir, { recursive: true, force: true });
	}
}

test("胜出后落选通道的请求会被 abort，而不是跑完", async () => {
	const aborted = [];
	const completed = [];
	const events = [];
	await withEngine({ anonymousHedgeDelayMs: 30 }, {
		onTiming: (event) => events.push(event),
		fetch: async (input, init) => {
			const url = String(input?.url ?? input);
			const signal = init?.signal;
			if (url.includes("mcp.exa.ai")) {
				await sleep(120);
				return mcpOk();
			}
			await new Promise((resolve, reject) => {
				const timer = setTimeout(resolve, 800);
				signal?.addEventListener("abort", () => {
					clearTimeout(timer);
					aborted.push(url);
					reject(new DOMException("aborted", "AbortError"));
				}, { once: true });
			});
			completed.push(url);
			return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
		},
	}, async (engine) => {
		const result = await engine.searchAnnotated({ query: "x" });
		assert.equal(result.backend, "exa");
		await sleep(120);
		assert.ok(aborted.length > 0, "落选通道没有被取消");
		assert.equal(completed.length, 0, "落选通道仍然跑完了");
		// 诊断日志要能区分「被取消」与「真失败」。
		const kinds = events.filter((event) => event.phase === "error").map((event) => event.kind);
		assert.ok(kinds.includes("aborted"), `未标记 aborted：${JSON.stringify(kinds)}`);
	});
});

test("默认对冲门槛不低于 1.4 秒（首条仍在途时才计）", async () => {
	const starts = [];
	await withEngine({ totalTimeoutMs: 6_000 }, {
		fetch: async (input, init) => {
			const url = String(input?.url ?? input);
			starts.push(Date.now());
			if (starts.length === 1) {
				// 首条一直挂着：第二条只能由「对冲」触发，而不是失败补位。
				await new Promise((resolve) => {
					const timer = setTimeout(resolve, 2_500);
					init?.signal?.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
				});
			}
			return new Response(JSON.stringify({ results: [] }), { status: 500, headers: { "content-type": "application/json" } });
		},
	}, async (engine) => {
		await assert.rejects(() => engine.searchDetailed({ query: "x" }));
		assert.ok(starts.length >= 2, "没有产生第二条通道");
		const gap = starts[1] - starts[0];
		assert.ok(gap >= 1_400, `对冲过早：${gap}ms`);
	});
});
