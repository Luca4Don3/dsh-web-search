/** 相同查询的在途合并：只共享一次上游调用，等待者可独立取消。 */
import assert from "node:assert/strict";
import test from "node:test";
const core = await import(new URL("../lib/search/engine.js", import.meta.url));
const mcp = (text) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text }] } }), { headers: { "content-type": "application/json" } });
const hit = "Title: 离线结果\nURL: https://example.test/page\nHighlights:\n摘要";

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}
async function waitFor(predicate, label) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await new Promise((r) => setImmediate(r));
  }
  throw new Error("timed out waiting for " + label);
}

test("相同查询的并发调用只发一次上游请求", async () => {
  let calls = 0;
  const gate = deferred();
  let startedResolve;
  const started = new Promise((r) => { startedResolve = r; });
  const engine = core.createSearchEngine({ retries: 0, anonymousHedge: false }, {
    fetch: async () => { calls++; startedResolve(); await gate.promise; return mcp(hit); },
  });
  try {
    const first = engine.search({ query: "same query" });
    await started;
    const second = engine.search({ query: "same query" });
    await waitFor(() => calls === 1, "one upstream call");
    await new Promise((r) => setImmediate(r));
    assert.equal(calls, 1, "same query must share the in-flight call");
    gate.resolve();
    const [a, b] = await Promise.all([first, second]);
    assert.equal(a.sources.length, 1);
    assert.equal(b.sources.length, 1);
    assert.equal(calls, 1);
  } finally {
    await engine.dispose();
  }
});

test("不同查询不会合并", async () => {
  let calls = 0;
  const gate = deferred();
  const engine = core.createSearchEngine({ retries: 0, anonymousHedge: false }, {
    fetch: async () => { calls++; await gate.promise; return mcp(hit); },
  });
  try {
    const first = engine.search({ query: "query A" });
    await waitFor(() => calls === 1, "first call");
    const second = engine.search({ query: "query B" });
    await waitFor(() => calls === 2, "second call");
    gate.resolve();
    await Promise.all([first, second]);
    assert.equal(calls, 2);
  } finally {
    await engine.dispose();
  }
});

test("只有全部等待者取消才中止共享请求", async () => {
  let calls = 0;
  let fetchSignal;
  const engine = core.createSearchEngine({ retries: 0, anonymousHedge: false }, {
    fetch: async (_url, init) => {
      calls++;
      fetchSignal = init.signal;
      return await new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(new Error("upstream aborted")), { once: true });
      });
    },
  });
  const one = new AbortController();
  const two = new AbortController();
  try {
    const first = engine.search({ query: "cancel query" }, one.signal);
    await waitFor(() => calls === 1, "first call");
    const second = engine.search({ query: "cancel query" }, two.signal);
    await new Promise((r) => setImmediate(r));
    one.abort();
    await assert.rejects(first, (error) => error.code === "ABORTED");
    assert.equal(fetchSignal.aborted, false, "one waiter must not abort the shared request");
    two.abort();
    await assert.rejects(second, (error) => error.code === "ABORTED");
    await waitFor(() => fetchSignal.aborted === true, "shared request abort");
  } finally {
    await engine.dispose();
  }
});
