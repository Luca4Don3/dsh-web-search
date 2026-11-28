/** 计费通道标注：只有密钥通道才加前缀，并带上额度余量。 */
import assert from "node:assert/strict";
import test from "node:test";
import { createPlugin, FreeFirstProvider } from "../lib/hosts/dsh.js";

/** 构造一个只回答固定通道的引擎替身。 */
function engineStub(result) {
	return {
		async search() { throw new Error("should use searchAnnotated"); },
		async searchAnnotated() { return result; },
		exaBudgetInfo() { return undefined; },
		async dispose() {},
	};
}

test("匿名通道的结果不加任何前缀", async () => {
	const provider = new FreeFirstProvider(engineStub({
		content: "正文", sources: [], truncated: false,
		backend: "exa", channel: "free", accessTier: "anonymous",
	}), 24_000);
	const result = await provider.search({ query: "x" });
	assert.equal(result.content, "正文");
	await provider.dispose();
});

test("计费通道前缀写明后端与本月额度", async () => {
	const provider = new FreeFirstProvider(engineStub({
		content: "正文", sources: [], truncated: false,
		backend: "exa", channel: "key", accessTier: "billable",
		exaBudget: { month: "2026-11", limitUsd: 10, spentUsd: 0.12, remainingUsd: 9.88 },
	}), 24_000);
	const result = await provider.search({ query: "x" });
	assert.equal(result.content, "【通道】exa · 计费通道（本月已用 $0.12 / $10，剩余 $9.88）\n\n正文");
	await provider.dispose();
});

test("计费通道但没有额度快照时仍然提示通道", async () => {
	const provider = new FreeFirstProvider(engineStub({
		content: "正文", sources: [], truncated: false,
		backend: "tavily", channel: "key", accessTier: "billable",
	}), 24_000);
	const result = await provider.search({ query: "x" });
	assert.equal(result.content, "【通道】tavily · 计费通道\n\n正文");
	await provider.dispose();
});

test("引擎没有注解能力时退回普通搜索", async () => {
	const provider = new FreeFirstProvider({
		async search() { return { content: "正文", sources: [], truncated: false }; },
		async dispose() {},
	}, 24_000);
	const result = await provider.search({ query: "x" });
	assert.equal(result.content, "正文");
	await provider.dispose();
});

test("插件导出通道标注类型所需的模块形状不变", () => {
	assert.equal(typeof createPlugin, "function");
	const plugin = createPlugin();
	assert.equal(plugin.name, "web-search");
	assert.ok(plugin.inject.includes("web"));
});
