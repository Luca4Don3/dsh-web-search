/** DSH 提供方按会话限流的离线测试：不触网、不读凭据。 */
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const { FreeFirstProvider } = await jiti.import(fileURLToPath(new URL("../src/hosts/dsh.ts", import.meta.url)));
const { createRateLimiter } = await jiti.import(fileURLToPath(new URL("../src/shared/rate-limit.ts", import.meta.url)));

function engine() {
  return {
    calls: 0,
    async search() {
      this.calls += 1;
      return { content: "ok", sources: [{ url: "https://example.com" }], truncated: false };
    },
    async dispose() {},
  };
}

test("同一会话超过突发额度后拒绝，且不再调用引擎", async () => {
  const fake = engine();
  const limiter = createRateLimiter({ perMinute: 1, burst: 1, now: () => 0 });
  const provider = new FreeFirstProvider(fake, undefined, limiter, () => "session-a");
  try {
    const first = await provider.search({ query: "q" });
    assert.equal(first.sources.length, 1);
    await assert.rejects(provider.search({ query: "q" }), (error) => error.code === "WEB_SEARCH_RATE_LIMITED");
    assert.equal(fake.calls, 1);
  } finally {
    await provider.dispose();
  }
});

test("不同会话不共享突发额度", async () => {
  const fake = engine();
  let session = "session-a";
  const limiter = createRateLimiter({ perMinute: 1, burst: 1, now: () => 0 });
  const provider = new FreeFirstProvider(fake, undefined, limiter, () => session);
  try {
    await provider.search({ query: "q" });
    session = "session-b";
    await provider.search({ query: "q" });
    assert.equal(fake.calls, 2);
    session = "session-a";
    await assert.rejects(provider.search({ query: "q" }), (error) => error.code === "WEB_SEARCH_RATE_LIMITED");
    assert.equal(fake.calls, 2);
  } finally {
    await provider.dispose();
  }
});
