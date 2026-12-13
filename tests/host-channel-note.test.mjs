/** 计费通道标注：不进入模型正文，只写宿主日志；提供方元数据随宿主版本可选展示。 */
import assert from "node:assert/strict";
import test from "node:test";
import { createPlugin, FreeFirstProvider, LocalFirstFetchProvider } from "../lib/hosts/dsh.js";

/** 构造一个只回答固定通道的引擎替身。 */
function engineStub(result) {
  return {
    async search() { throw new Error("should use searchAnnotated"); },
    async searchAnnotated() { return result; },
    exaBudgetInfo() { return undefined; },
    async dispose() {},
  };
}

/** 记录计费通道回调；返回收集器。 */
function recorder() {
  const lines = [];
  return { lines, onKeyedUse: (result) => lines.push(result) };
}

test("匿名通道的结果不加任何前缀，也不触发计费记录", async () => {
  const seen = recorder();
  const provider = new FreeFirstProvider(engineStub({
    content: "正文", sources: [], truncated: false,
    backend: "exa", channel: "free", accessTier: "anonymous",
  }), seen.onKeyedUse);
  const result = await provider.search({ query: "x" });
  assert.equal(result.content, "正文");
  assert.deepEqual(seen.lines, []);
  await provider.dispose();
});

test("计费通道不污染正文：内容原样返回，回调拿到后端与额度快照", async () => {
  const seen = recorder();
  const provider = new FreeFirstProvider(engineStub({
    content: "正文", sources: [], truncated: false,
    backend: "exa", channel: "key", accessTier: "billable",
    exaBudget: { month: "2026-11", limitUsd: 10, spentUsd: 0.12, remainingUsd: 9.88 },
  }), seen.onKeyedUse);
  const result = await provider.search({ query: "x" });
  assert.equal(result.content, "正文");
  assert.equal(seen.lines.length, 1);
  assert.equal(seen.lines[0].backend, "exa");
  assert.equal(seen.lines[0].exaBudget.spentUsd, 0.12);
  await provider.dispose();
});

test("计费通道没有额度快照时仍然记录", async () => {
  const seen = recorder();
  const provider = new FreeFirstProvider(engineStub({
    content: "正文", sources: [], truncated: false,
    backend: "tavily", channel: "key", accessTier: "billable",
  }), seen.onKeyedUse);
  const result = await provider.search({ query: "x" });
  assert.equal(result.content, "正文");
  assert.equal(seen.lines.length, 1);
  await provider.dispose();
});

test("引擎没有注解能力时退回普通搜索", async () => {
  const provider = new FreeFirstProvider({
    async search() { return { content: "正文", sources: [], truncated: false }; },
    async dispose() {},
  });
  const result = await provider.search({ query: "x" });
  assert.equal(result.content, "正文");
  await provider.dispose();
});

test("提供方元数据：标题非空、说明带必需的英文条目", () => {
  const search = new FreeFirstProvider({ async search() { throw new Error("unused"); }, async dispose() {} });
  const fetch = new LocalFirstFetchProvider({ timeoutMs: 1_000, maxResponseBytes: 1_024, maxChars: 1_000, maxRedirects: 1, remoteFallback: "off" });
  for (const provider of [search, fetch]) {
    assert.equal(typeof provider.title, "string");
    assert.ok(provider.title.length > 0);
    assert.equal(typeof provider.description.en, "string");
    assert.ok(provider.description.en.length > 0);
    assert.equal(typeof provider.description.zh, "string");
  }
});

test("插件导出通道标注类型所需的模块形状不变", () => {
  assert.equal(typeof createPlugin, "function");
  const plugin = createPlugin();
  assert.equal(plugin.name, "web-search");
  assert.ok(plugin.inject.includes("web"));
});
