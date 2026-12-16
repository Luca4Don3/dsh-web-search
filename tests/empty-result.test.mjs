/** 空结果不等于通道失败：官方 Search API 把空结果数组视为成功。 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSearchEngine } from "../lib/search/index.js";

const mcp = (text) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text }] } }),
	{ headers: { "content-type": "application/json" } });
const emptyMcp = () => mcp(JSON.stringify({ results: [] }));

async function run(fetchImpl, extra = {}) {
	const dir = await mkdtemp(join(tmpdir(), "empty-result-"));
	const engine = createSearchEngine({ allowBillable: false, retries: 0, stateDirectory: dir, totalTimeoutMs: 10_000, anonymousHedge: false, ...extra },
		{ env: {}, resolveKey: async () => undefined, fetch: fetchImpl });
	try {
		return await engine.searchAnnotated({ query: "冷门查询" });
	} finally {
		await engine.dispose();
		await rm(dir, { recursive: true, force: true });
	}
}

test("所有通道都返回空结果时，是「没搜到」而不是失败", async () => {
	const result = await run(async () => emptyMcp());
	assert.equal(result.sources.length, 0);
	assert.match(String(result.content ?? ""), /没有找到/u);
	// 如实报出是哪个通道给出的空结果。
	assert.equal(result.channel, "free");
	assert.equal(typeof result.backend, "string");
});

test("默认对冲路径（anonymousHedge=true）下所有通道均空结果时，同样返回「没搜到」而非失败", async () => {
	const result = await run(async () => emptyMcp(), { anonymousHedge: true });
	assert.equal(result.sources.length, 0);
	assert.match(String(result.content ?? ""), /没有找到/u);
	assert.equal(result.channel, "free");
});

test("默认对冲路径下部分空结果仍继续尝试后续通道并采用有效结果", async () => {
	const result = await run(async (input) => {
		if (String(input).includes("api.tavily.com")) {
			return new Response(JSON.stringify({ results: [{ url: "https://ok.example/hedged", title: "ok", content: "摘要" }] }),
				{ headers: { "content-type": "application/json" } });
		}
		return emptyMcp();
	}, { anonymousHedge: true });
	assert.equal(result.backend, "tavily");
	assert.equal(result.sources.length, 1);
});

test("空结果仍会继续尝试后续通道，且有人给了结果就用它", async () => {
	let calls = 0;
	const result = await run(async (input) => {
		calls += 1;
		// 前两家空，第三家给结果。
		if (calls <= 2) return emptyMcp();
		// 第三家是 Tavily（REST），返回它自己的结果形状。
		return new Response(JSON.stringify({ results: [{ url: "https://ok.example/a", title: "ok", content: "摘要" }] }),
			{ headers: { "content-type": "application/json" } });
	});
	assert.ok(result.sources.length > 0, "应继续回退并拿到结果");
});

test("真正的失败仍然是失败，不被空结果掩盖", async () => {
	await assert.rejects(() => run(async () => new Response("boom", { status: 500 })), /SEARCH_FAILED|所有搜索通道均不可用|boom/u);
});
