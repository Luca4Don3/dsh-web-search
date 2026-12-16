/** Pi 运行时跨调用状态回归：缓存（含超长落盘）、通道粘性与延迟密钥解析。 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const loaded = await jiti.import(fileURLToPath(new URL("../../src/hosts/pi.ts", import.meta.url)));
const plugin = loaded.default ?? loaded;

function setupTool(options = {}) {
	let tool;
	plugin({ registerTool: (value) => { tool = value; }, registerCommand: () => {} }, {
		credentialStore: {
			kind: "none",
			read: async () => ({ status: "missing" }),
			write: async () => ({ status: "unavailable", reason: "offline" }),
			clear: async () => ({ status: "missing" }),
		},
		...options,
	});
	return tool;
}

async function withEnv(vars, fn) {
	const keys = [
		"PI_WEB_SEARCH_CACHE_TTL_MS", "PI_WEB_SEARCH_RETRIES", "PI_WEB_SEARCH_ANONYMOUS_HEDGE",
		"PI_WEB_SEARCH_ALLOW_BILLABLE", "PI_WEB_SEARCH_FREE_COOLDOWN_MS",
		"EXA_API_KEY", "SERPAPI_API_KEY",
	];
	const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
	for (const key of keys) {
		if (vars[key] === undefined) delete process.env[key];
		else process.env[key] = String(vars[key]);
	}
	try {
		return await fn();
	} finally {
		for (const [key, value] of Object.entries(saved)) {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
	}
}

test("Pi 跨调用复用缓存：重复查询只发一次网络请求，超长正文二次命中仍写出有效落盘文件", async () => {
	const tool = setupTool();
	const originalFetch = globalThis.fetch;
	let calls = 0;
	const longBody = `Title: 缓存长文\nURL: https://cache.example/long\nHighlights:\n${"长".repeat(25_000)}`;
	globalThis.fetch = async () => {
		calls += 1;
		return new Response(JSON.stringify({ result: { content: [{ type: "text", text: longBody }] } }), {
			headers: { "content-type": "application/json" },
		});
	};
	try {
		await withEnv({ PI_WEB_SEARCH_CACHE_TTL_MS: "60000", PI_WEB_SEARCH_RETRIES: "0", PI_WEB_SEARCH_ANONYMOUS_HEDGE: "0" }, async () => {
			const first = await tool.execute("c1", { query: "缓存测试", provider: "exa" });
			const second = await tool.execute("c2", { query: "缓存测试", provider: "exa" });
			assert.equal(calls, 1, "第二次同查询应命中内存缓存");
			assert.equal(first.details.truncated, true);
			assert.equal(second.details.truncated, true);
			assert.ok(typeof second.details.fullTextPath === "string" && existsSync(second.details.fullTextPath));
			assert.ok(readFileSync(second.details.fullTextPath, "utf8").length > 24_000);
		});
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("Pi 跨调用保持通道粘性：上一轮匿名赢家在下一轮排到队首", async () => {
	let now = 10_000;
	const tool = setupTool({ quotaClock: () => now });
	const originalFetch = globalThis.fetch;
	const hosts = [];
	globalThis.fetch = async (url) => {
		const host = new URL(String(url)).hostname;
		hosts.push(host);
		if (host === "search.parallel.ai") {
			return new Response(JSON.stringify({
				result: { content: [{ type: "text", text: JSON.stringify({ results: [{ url: "https://p.example/a", title: "P", excerpts: ["摘要"] }] }) }] },
			}), { headers: { "content-type": "application/json" } });
		}
		return new Response("offline", { status: 503 });
	};
	try {
		await withEnv({ PI_WEB_SEARCH_RETRIES: "0", PI_WEB_SEARCH_ANONYMOUS_HEDGE: "0", PI_WEB_SEARCH_FREE_COOLDOWN_MS: "0" }, async () => {
			const first = await tool.execute("a1", { query: "第一轮" });
			assert.equal(first.details.provider, "parallel");
			assert.deepEqual(hosts, ["mcp.exa.ai", "search.parallel.ai"]);
			hosts.length = 0;
			now += 1_000;
			const second = await tool.execute("a2", { query: "第二轮" });
			assert.equal(second.details.provider, "parallel");
			assert.deepEqual(hosts, ["search.parallel.ai"], "第二轮应直接先试上一轮赢家 parallel");
		});
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("授权计费但匿名成功时，无关后端的非法密钥不会阻断匿名搜索", async () => {
	const tool = setupTool();
	const originalFetch = globalThis.fetch;
	globalThis.fetch = async () => new Response(JSON.stringify({
		result: { content: [{ type: "text", text: "Title: Ok\nURL: https://ok.example/a\nHighlights:\n正常匿名结果" }] },
	}), { headers: { "content-type": "application/json" } });
	try {
		await withEnv({
			PI_WEB_SEARCH_ALLOW_BILLABLE: "true",
			PI_WEB_SEARCH_RETRIES: "0",
			SERPAPI_API_KEY: "非法中文密钥",
		}, async () => {
			const result = await tool.execute("lazy1", { query: "匿名命中" });
			assert.equal(result.details.channel, "free");
			assert.equal(result.details.accessTier, "anonymous");
		});
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("非 Exa 后端模型可见正文保留 800 字摘要且落盘时必带完整路径，details 仍保持 200 字紧凑预览", async () => {
	const tool = setupTool();
	const originalFetch = globalThis.fetch;
	const longSnippet = `${"前段".repeat(120)}MARKER_BEYOND_200${"后段".repeat(15000)}`;
	globalThis.fetch = async () => new Response(JSON.stringify({
		results: [{ url: "https://tavily.example/long", title: "长摘要", content: longSnippet }],
	}), { headers: { "content-type": "application/json" } });
	try {
		await withEnv({ PI_WEB_SEARCH_RETRIES: "0", PI_WEB_SEARCH_ANONYMOUS_HEDGE: "0" }, async () => {
			const result = await tool.execute("s1", { query: "摘要测试", provider: "tavily" });
			assert.ok(result.content[0].text.includes("MARKER_BEYOND_200"), "模型可见正文不应被腰斩到 200 字");
			assert.ok(result.details.sources[0].snippet.length <= 200, "details.sources 仍保持 200 字紧凑预览");
			assert.equal(result.details.truncated, true);
			assert.ok(typeof result.details.fullTextPath === "string");
			assert.ok(result.content[0].text.includes(result.details.fullTextPath), "落盘路径必须出现在模型可见正文中");
		});
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("注册时按当下环境变量动态生成 provider 枚举，不冻结在模块加载时刻", async () => {
	const saved = process.env.SEARXNG_URL;
	try {
		process.env.SEARXNG_URL = "http://127.0.0.1:8080";
		const tool = setupTool();
		const literals = tool.parameters.properties.provider.anyOf.map((item) => item.const);
		assert.ok(literals.includes("searxng"), "注册前设置的 SEARXNG_URL 应进入 provider 枚举");
	} finally {
		if (saved === undefined) delete process.env.SEARXNG_URL;
		else process.env.SEARXNG_URL = saved;
	}
});
