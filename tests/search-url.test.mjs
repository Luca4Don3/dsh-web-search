/** URL 规范化去重的离线测试：不发起网络请求。 */
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const { canonicalSourceKey } = await jiti.import(fileURLToPath(new URL("../src/search/url.ts", import.meta.url)));
const { extractSources } = await jiti.import(fileURLToPath(new URL("../src/search/engine.ts", import.meta.url)));

test("规范化只消除明确的跟踪差异，不合并语义不同的查询参数", () => {
  const base = "https://example.com/paper?id=42";
  assert.equal(canonicalSourceKey("https://www.Example.com/paper?id=42&utm_source=x#frag"), canonicalSourceKey(base));
  assert.equal(canonicalSourceKey("https://example.com:443/paper?id=42"), canonicalSourceKey(base));
  assert.notEqual(canonicalSourceKey("https://example.com/paper?id=42&page=2"), canonicalSourceKey(base));
  assert.notEqual(canonicalSourceKey("http://example.com/paper?id=42"), canonicalSourceKey(base));
  assert.notEqual(canonicalSourceKey("https://example.com/other?id=42"), canonicalSourceKey(base));
});

test("extractSources 保留首次出现的 URL，并去掉跟踪参数变体", () => {
  const text = [
    "Title: First",
    "URL: https://example.com/paper?utm_source=newsletter",
    "Highlights: summary",
    "---",
    "Title: Duplicate",
    "URL: https://www.example.com/paper#section",
    "Highlights: summary",
    "---",
    "Title: Other",
    "URL: https://example.com/paper?page=2",
    "Highlights: summary",
  ].join("\n");
  const sources = extractSources(text, 10);
  assert.equal(sources.length, 2);
  assert.equal(sources[0].url, "https://example.com/paper?utm_source=newsletter");
  assert.equal(sources[1].url, "https://example.com/paper?page=2");
});
