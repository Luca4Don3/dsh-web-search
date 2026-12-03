/** 匿名通道顺序：按实测胜率排，parallel 在 tavily 之前。 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSearchEngine } from "../lib/search/index.js";
import { ANONYMOUS_PROVIDER_ORDER, BILLABLE_PROVIDER_ORDER } from "../lib/search/registry.js";

test("匿名顺序为 exa → parallel → tavily → firecrawl → tinyfish → searxng", () => {
	// 依据 127 次搜索的计时日志：exa 96%、parallel 100%（2/2）、tavily 55%、firecrawl 0%。
	assert.deepEqual([...ANONYMOUS_PROVIDER_ORDER], ["exa", "parallel", "tavily", "firecrawl", "tinyfish", "searxng"]);
	// 计费顺序不受影响：Exa 计费通道仍排第一。
	assert.deepEqual([...BILLABLE_PROVIDER_ORDER], ["exa", "tavily", "parallel", "firecrawl", "serpapi"]);
});

test("exa 失败后先试 parallel，而不是 tavily", async () => {
	const dir = await mkdtemp(join(tmpdir(), "order-probe-"));
	const seen = [];
	const engine = createSearchEngine({ allowBillable: false, retries: 0, stateDirectory: dir, totalTimeoutMs: 10_000, anonymousHedge: false }, {
		env: {},
		resolveKey: async () => undefined,
		fetch: async (input) => {
			const url = String(input?.url ?? input);
			seen.push(new URL(url).hostname);
			// 前两家都失败，确保顺序被完整走完。
			if (seen.length <= 2) return new Response("boom", { status: 500 });
			return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: JSON.stringify({ results: [{ url: "https://ok.example", title: "ok", excerpts: ["x"] }] }) }] } }),
				{ headers: { "content-type": "application/json" } });
		},
	});
	try {
		await engine.searchDetailed({ query: "x" });
	} catch {
		// 三家都失败也无所谓：这里只关心顺序。
	} finally {
		await engine.dispose();
		await rm(dir, { recursive: true, force: true });
	}
	assert.deepEqual(seen.slice(0, 3), ["mcp.exa.ai", "search.parallel.ai", "api.tavily.com"]);
});
