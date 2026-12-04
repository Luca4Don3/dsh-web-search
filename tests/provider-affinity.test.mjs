/** 通道粘性：上一轮的匿名赢家短时间内在队首；可显式关闭。 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSearchEngine } from "../lib/search/index.js";

const mcp = (text) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text }] } }),
	{ headers: { "content-type": "application/json" } });
const exaReply = () => mcp("Title: Exa\nURL: https://exa.example/a\nHighlights:\n摘要");
const parallelReply = () => mcp(JSON.stringify({ results: [{ url: "https://parallel.example/a", title: "P", excerpts: ["摘要"] }] }));

async function withEngine(options, fetchImpl, run) {
	const dir = await mkdtemp(join(tmpdir(), "affinity-"));
	const engine = createSearchEngine({ allowBillable: false, retries: 0, stateDirectory: dir, totalTimeoutMs: 10_000, anonymousHedge: false, ...options },
		{ env: {}, resolveKey: async () => undefined, fetch: fetchImpl });
	try {
		return await run(engine);
	} finally {
		await engine.dispose();
		await rm(dir, { recursive: true, force: true });
	}
}

test("赢家会在下一轮排到队首", async () => {
	const starts = [];
	let exaFails = 1;
	await withEngine({}, async (input) => {
		const host = new URL(String(input?.url ?? input)).hostname;
		starts.push(host);
		if (host === "mcp.exa.ai") {
			if (exaFails-- > 0) return new Response("boom", { status: 500 });
			return exaReply();
		}
		if (host === "search.parallel.ai") return parallelReply();
		return new Response("boom", { status: 500 });
	}, async (engine) => {
		const first = await engine.searchAnnotated({ query: "a" });
		assert.equal(first.backend, "parallel");
		starts.length = 0;
		// 第二轮：parallel 凭粘性排到队首，exa 这次可用也不该被先试。
		const second = await engine.searchAnnotated({ query: "b" });
		assert.equal(second.backend, "parallel");
		assert.equal(starts[0], "search.parallel.ai");
	});
});

test("providerAffinity=false 时始终按静态顺序", async () => {
	const starts = [];
	let exaFails = 1;
	await withEngine({ providerAffinity: false }, async (input) => {
		const host = new URL(String(input?.url ?? input)).hostname;
		starts.push(host);
		if (host === "mcp.exa.ai") {
			if (exaFails-- > 0) return new Response("boom", { status: 500 });
			return exaReply();
		}
		if (host === "search.parallel.ai") return parallelReply();
		return new Response("boom", { status: 500 });
	}, async (engine) => {
		await engine.searchAnnotated({ query: "a" });
		starts.length = 0;
		const second = await engine.searchAnnotated({ query: "b" });
		assert.equal(second.backend, "exa");
		assert.equal(starts[0], "mcp.exa.ai");
	});
});
