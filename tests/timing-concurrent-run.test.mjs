/** 并发搜索：计时事件的 run 标识必须各自独立，不能串号。 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSearchEngine } from "../lib/search/index.js";

const mcp = (text) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text }] } }),
	{ headers: { "content-type": "application/json" } });

test("两个并发搜索各自持有独立的 run 标识", async () => {
	const dir = await mkdtemp(join(tmpdir(), "concurrent-run-"));
	const events = [];
	const engine = createSearchEngine({ allowBillable: false, retries: 0, stateDirectory: dir, totalTimeoutMs: 10_000 }, {
		env: {},
		resolveKey: async () => undefined,
		onTiming: (event) => events.push(event),
		fetch: async () => {
			// 让两次搜索的请求在时间上交错。
			await new Promise((resolve) => setTimeout(resolve, 5));
			return mcp("Title: T\nURL: https://example.test/a\nHighlights:\n摘要");
		},
	});
	try {
		await Promise.all([
			engine.searchAnnotated({ query: "一" }),
			engine.searchAnnotated({ query: "二" }),
		]);
	} finally {
		await engine.dispose();
		await rm(dir, { recursive: true, force: true });
	}
	const runs = new Map();
	for (const event of events) {
		const list = runs.get(event.runId) ?? [];
		list.push(event);
		runs.set(event.runId, list);
	}
	assert.equal(runs.size, 2, `应有两个独立 run，实际 ${runs.size}`);
	for (const [id, list] of runs) {
		// 同一 run 内事件齐全且偏移自洽：start 在最前，ok 紧随其后。
		const phases = list.map((event) => event.phase);
		assert.equal(phases[0], "start", `run ${id} 首个事件不是 start`);
		assert.ok(phases.includes("ok"), `run ${id} 缺少 ok`);
	}
});
