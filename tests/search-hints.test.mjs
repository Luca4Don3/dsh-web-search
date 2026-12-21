/** SearchHints 站点约束的离线测试。 */
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const { parseSearchHints, sourceMatchesHints } = await jiti.import(fileURLToPath(new URL("../src/search/hints.ts", import.meta.url)));
const core = await import(new URL("../lib/search/engine.js", import.meta.url));
const mcp = (text) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text }] } }), { headers: { "content-type": "application/json" } });

test("解析 site: 与 -site:，并让排除优先", () => {
  const hints = parseSearchHints("rust site:GitHub.com -site:gist.github.com site:example.org release");
  assert.deepEqual(hints.includeDomains, ["github.com", "example.org"]);
  assert.deepEqual(hints.excludeDomains, ["gist.github.com"]);
  assert.equal(hints.hasDomainFilter, true);
  const conflict = parseSearchHints("site:example.com -site:example.com");
  assert.deepEqual(conflict.includeDomains, []);
  assert.deepEqual(conflict.excludeDomains, ["example.com"]);
  assert.equal(parseSearchHints("plain query").hasDomainFilter, false);
});

test("站点匹配按域名边界判断，包含子域并拒绝后缀伪装", () => {
  const include = parseSearchHints("site:github.com");
  assert.equal(sourceMatchesHints("https://github.com/a", include), true);
  assert.equal(sourceMatchesHints("https://docs.github.com/a", include), true);
  assert.equal(sourceMatchesHints("https://www.github.com/a", include), true);
  assert.equal(sourceMatchesHints("https://notgithub.com/a", include), false);
  assert.equal(sourceMatchesHints("https://github.com.evil.test/a", include), false);
  const exclude = parseSearchHints("-site:gist.github.com");
  assert.equal(sourceMatchesHints("https://gist.github.com/a", exclude), false);
  assert.equal(sourceMatchesHints("https://github.com/a", exclude), true);
  assert.equal(sourceMatchesHints("https://example.com/a", exclude), true);
});

test("引擎按 site: 过滤来源并重新渲染正文", async () => {
  const engine = core.createSearchEngine({ retries: 0, anonymousHedge: false }, {
    fetch: async () => mcp("Title: GitHub\nURL: https://github.com/a\nHighlights:\ngithub\n---\nTitle: Other\nURL: https://example.com/b\nHighlights:\nother"),
  });
  try {
    const result = await engine.search({ query: "site:github.com test" });
    assert.equal(result.sources.length, 1);
    assert.equal(new URL(result.sources[0].url).hostname, "github.com");
    assert.doesNotMatch(result.content ?? "", /example\.com/u);
  } finally {
    await engine.dispose();
  }
});

test("引擎按 -site: 排除来源", async () => {
  const engine = core.createSearchEngine({ retries: 0, anonymousHedge: false }, {
    fetch: async () => mcp("Title: GitHub\nURL: https://github.com/a\nHighlights:\ngithub\n---\nTitle: Other\nURL: https://example.com/b\nHighlights:\nother"),
  });
  try {
    const result = await engine.search({ query: "-site:example.com test" });
    assert.equal(result.sources.length, 1);
    assert.equal(new URL(result.sources[0].url).hostname, "github.com");
  } finally {
    await engine.dispose();
  }
});
