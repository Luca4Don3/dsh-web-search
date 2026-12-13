/** provider enum 只列出此刻真的能用的通道，未配置的不进 schema。 */
import assert from "node:assert/strict";
import test from "node:test";
import { selectableProviders } from "../../lib/search/selectable.js";

test("默认环境只列出匿名通道，不列 SerpApi 与未配置的 SearXNG", () => {
  const ids = selectableProviders({});
  assert.ok(ids.includes("exa"));
  assert.ok(ids.includes("parallel"));
  assert.ok(ids.includes("tavily"));
  assert.ok(ids.includes("firecrawl"));
  assert.ok(ids.includes("tinyfish"));
  assert.ok(!ids.includes("serpapi"), "SerpApi 只有计费通道，未配置密钥时不该出现在 enum 里");
  assert.ok(!ids.includes("searxng"), "SearXNG 需要自建地址，未配置时不该出现");
});

test("配置了密钥或自建地址后，对应通道才出现在 enum 里", () => {
  assert.ok(selectableProviders({ SERPAPI_API_KEY: "x" }).includes("serpapi"));
  assert.ok(selectableProviders({ SEARXNG_URL: "https://searx.example" }).includes("searxng"));
  assert.ok(!selectableProviders({ SERPAPI_API_KEY: "   " }).includes("serpapi"), "空白密钥不算配置");
});

test("enum 顺序与 PROVIDER_IDS 一致，便于阅读与断言", () => {
  const ids = selectableProviders({ SERPAPI_API_KEY: "x", SEARXNG_URL: "https://searx.example" });
  const order = ["exa", "parallel", "tavily", "firecrawl", "serpapi", "tinyfish", "searxng"];
  assert.deepEqual(ids, order);
});
