/** 查询缓存与结果域名多样化；全部离线，不读取凭据或读取真实网络。 */
import assert from "node:assert/strict";
import test from "node:test";
import { createSearchEngine } from "../lib/search/engine.js";

const json = (body) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const rows = [
	{ url: "https://a.example/1", title: "A1", content: "a" },
	{ url: "https://a.example/2", title: "A2", content: "a" },
	{ url: "https://a.example/3", title: "A3", content: "a" },
	{ url: "https://b.example/1", title: "B1", content: "b" },
	{ url: "https://c.example/1", title: "C1", content: "c" },
];

test("缓存命中时同一查询只发一次请求", async () => {
	let calls = 0;
	const engine = createSearchEngine({ cacheTtlMs: 60_000, retries: 0 }, {
		fetch: async () => { calls += 1; return json({ results: rows }); },
	});
	try {
		const first = await engine.search({ query: "缓存", provider: "tavily" });
		const second = await engine.search({ query: "缓存", provider: "tavily" });
		assert.equal(calls, 1);
		assert.deepEqual(second.sources.map((s) => s.url), first.sources.map((s) => s.url));
	} finally { await engine.dispose(); }
});

test("cacheTtlMs=0 关闭缓存，不同查询不串结果", async () => {
	let calls = 0;
	const engine = createSearchEngine({ retries: 0 }, {
		fetch: async () => { calls += 1; return json({ results: rows }); },
	});
	try {
		await engine.search({ query: "一", provider: "tavily" });
		await engine.search({ query: "一", provider: "tavily" });
		assert.equal(calls, 2);
	} finally { await engine.dispose(); }
	const other = createSearchEngine({ cacheTtlMs: 60_000, retries: 0 }, {
		fetch: async () => { calls += 1; return json({ results: rows }); },
	});
	try {
		await other.search({ query: "甲", provider: "tavily" });
		await other.search({ query: "乙", provider: "tavily" });
		assert.equal(calls, 4);
	} finally { await other.dispose(); }
});

test("同域最多两条先出现，其余按原顺序保留在后面", async () => {
	const engine = createSearchEngine({ retries: 0 }, { fetch: async () => json({ results: rows }) });
	try {
		const result = await engine.search({ query: "多样性", provider: "tavily", maxResults: 5 });
		assert.deepEqual(result.sources.map((source) => source.title), ["A1", "A2", "B1", "C1", "A3"]);
	} finally { await engine.dispose(); }
});
