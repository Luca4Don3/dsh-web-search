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

test("缓存命中时重置 attempts、failures 与 warnings，不重复上报上一轮回退", async () => {
	let calls = 0;
	const engine = createSearchEngine({ cacheTtlMs: 60_000, retries: 0, anonymousHedge: false }, {
		fetch: async (url) => {
			calls += 1;
			if (String(url).includes("api.tavily.com")) return json({ results: rows });
			return new Response("offline", { status: 503 });
		},
	});
	try {
		const first = await engine.searchDetailed({ query: "回退后缓存" });
		assert.equal(first.backend, "tavily");
		assert.equal(first.attempts, 3);
		assert.equal(first.failures.length, 2);
		const second = await engine.searchDetailed({ query: "回退后缓存" });
		assert.equal(calls, 3, "第二次同查询应命中缓存");
		assert.equal(second.attempts, 0);
		assert.deepEqual(second.failures, []);
		assert.deepEqual(second.warnings, []);
	} finally { await engine.dispose(); }
});

test("HTTP 日期型 Retry-After 使用引擎注入时钟计算冷却", async () => {
	const baseNow = Date.parse("2026-12-01T00:00:00Z");
	const engine = createSearchEngine({ retries: 0, anonymousHedge: false }, {
		clock: () => baseNow,
		fetch: async () => new Response("rate limited", {
			status: 429,
			headers: { "retry-after": "Tue, 01 Dec 2026 00:02:00 GMT" },
		}),
	});
	try {
		await assert.rejects(engine.searchDetailed({ query: "日期限流", provider: "tavily" }), (error) => {
			assert.equal(error.failures?.[0]?.retryAfterMs, 120_000);
			return true;
		});
	} finally { await engine.dispose(); }
});
