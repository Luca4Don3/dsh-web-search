/** 单条摘要限长：一条上游高亮不能吃掉整份输出的字符预算。 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSearchEngine } from "../lib/search/index.js";

const mcp = (text) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text }] } }),
	{ headers: { "content-type": "application/json" } });

async function search(text) {
	const dir = await mkdtemp(join(tmpdir(), "snippet-cap-"));
	const engine = createSearchEngine({ allowBillable: false, retries: 0, stateDirectory: dir, maxChars: 24_000 }, {
		env: {},
		resolveKey: async () => undefined,
		fetch: async () => mcp(text),
	});
	try {
		return await engine.search({ query: "x" });
	} finally {
		await engine.dispose();
		await rm(dir, { recursive: true, force: true });
	}
}

test("超长摘要被裁到 800 字符并带省略号", async () => {
	const long = "很长的摘要".repeat(500);
	const result = await search(`Title: T\nURL: https://example.test/a\nHighlights:\n${long}`);
	const snippet = result.sources[0]?.snippet ?? "";
	assert.ok(snippet.length > 0, "来源缺少摘要");
	assert.ok(snippet.length <= 800, `摘要过长：${snippet.length}`);
	assert.ok(snippet.endsWith("…"), "缺少截断标记");
});

test("短摘要原样保留，不加省略号", async () => {
	const result = await search("Title: T\nURL: https://example.test/a\nHighlights:\n简短摘要");
	assert.match(result.content, /简短摘要/u);
	assert.ok(!result.content.includes("简短摘要…"));
});
