/** SearXNG 请求形状、响应解析与路由开关；全部离线。 */
import assert from "node:assert/strict";
import test from "node:test";
import { createSearchEngine } from "../lib/search/engine.js";
import { buildSearxngRequest, normalizeSearxngBase, parseSearxngResponse } from "../lib/search/providers/searxng.js";

const json = (body) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const searxBody = () => json({ results: [{ url: "https://doc.example/page", title: "文档", content: "摘要", publishedDate: "2026-01-01T00:00:00.000Z" }] });

test("构造 GET 请求：JSON 格式、查询编码与地址归一化", () => {
	const request = buildSearxngRequest("https://searx.example///", "中文 query", 5);
	assert.equal(request.method, "GET");
	const url = new URL(request.url);
	assert.equal(url.origin + url.pathname, "https://searx.example/search");
	assert.equal(url.searchParams.get("q"), "中文 query");
	assert.equal(url.searchParams.get("format"), "json");
	assert.equal(request.headers.accept, "application/json");
	assert.equal(normalizeSearxngBase(" https://searx.example/ "), "https://searx.example");
	assert.throws(() => normalizeSearxngBase("ftp://searx.example"), /searxng 地址/u);
});

test("解析 results 数组：去重、丢弃非 http 链接并保留发布时间", () => {
	const rows = parseSearxngResponse(JSON.stringify({
		results: [
			{ url: "https://a.example/1", title: "A", content: "摘要", publishedDate: "2026-01-01T00:00:00Z" },
			{ url: "https://a.example/1", title: "重复" },
			{ url: "javascript:alert(1)", title: "坏链接" },
			{ url: "https://b.example/2", title: "B" },
		],
	}), 5);
	assert.deepEqual(rows.map((row) => row.url), ["https://a.example/1", "https://b.example/2"]);
	assert.equal(rows[0].snippet, "摘要");
	assert.equal(rows[0].publishedAt, "2026-01-01T00:00:00Z");
});

test("配置实例地址后参与路由，返回 searxng 结果", async () => {
	const calls = [];
	const engine = createSearchEngine({ searxngBaseUrl: "https://searx.example", retries: 0 }, {
		fetch: async (url) => {
			calls.push(String(url));
			return String(url).startsWith("https://searx.example/search") ? searxBody() : new Response("offline", { status: 503 });
		},
	});
	try {
		const result = await engine.search({ query: "自建搜索", provider: "searxng" });
		assert.equal(result.backend, "searxng");
		assert.equal(result.accessTier, "anonymous");
		assert.equal(result.sources[0].title, "文档");
		assert.equal(calls.length, 1);
		assert.equal(calls[0].includes("q=%E8%87%AA%E5%BB%BA%E6%90%9C%E7%B4%A2"), true);
	} finally { await engine.dispose(); }
});

test("未配置地址时 searxng 不参与 auto 路由，显式选择报 INVALID_CONFIG", async () => {
	const calls = [];
	const engine = createSearchEngine({ retries: 0 }, {
		fetch: async (url) => { calls.push(String(url)); return new Response("offline", { status: 503 }); },
	});
	try {
		await assert.rejects(engine.search({ query: "x", provider: "searxng" }), (error) => error.code === "INVALID_CONFIG");
		await assert.rejects(engine.search({ query: "x" }), (error) => error.code === "SEARCH_FAILED");
		assert.equal(calls.some((url) => url.includes("searx")), false);
	} finally { await engine.dispose(); }
});
