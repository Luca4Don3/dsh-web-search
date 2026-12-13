/** provider enum 只列出此刻真的能走通的通道，未配置/未授权的不进 schema。 */
import assert from "node:assert/strict";
import test from "node:test";
import { selectableProviders } from "../../lib/search/selectable.js";

test("默认环境只列匿名通道：不列 SerpApi（未授权计费），也不列未配置的 SearXNG", () => {
  const ids = selectableProviders({});
  for (const id of ["exa", "parallel", "tavily", "firecrawl", "tinyfish"]) assert.ok(ids.includes(id), id);
  assert.ok(!ids.includes("serpapi"), "未授权计费时 SerpApi 绝不会被尝试，不该列出");
  assert.ok(!ids.includes("searxng"), "SearXNG 需要自建地址");
});

test("授权计费后 SerpApi 才出现——判据是授权而不是密钥，密钥可能在凭据库里", () => {
  assert.ok(selectableProviders({}, { allowBillable: true }).includes("serpapi"));
  assert.ok(!selectableProviders({ SERPAPI_API_KEY: "x" }, { allowBillable: false }).includes("serpapi"));
});

test("配置了自建地址才出现 SearXNG；空白不算配置", () => {
  assert.ok(selectableProviders({ SEARXNG_URL: "https://searx.example" }).includes("searxng"));
  assert.ok(!selectableProviders({ SEARXNG_URL: "   " }).includes("searxng"));
});

test("顺序与 PROVIDER_IDS 一致", () => {
  const ids = selectableProviders({ SEARXNG_URL: "https://searx.example" }, { allowBillable: true });
  assert.deepEqual(ids, ["exa", "parallel", "tavily", "firecrawl", "serpapi", "tinyfish", "searxng"]);
});
