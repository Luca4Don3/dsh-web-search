/** 令牌桶限流的离线测试。 */
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const { createRateLimiter } = await jiti.import(fileURLToPath(new URL("../src/shared/rate-limit.ts", import.meta.url)));

test("令牌桶按 burst 放行、按分钟补充，并按 key 隔离", () => {
  let clock = 0;
  const limiter = createRateLimiter({ perMinute: 60, burst: 2, now: () => clock });
  assert.equal(limiter.take("a").allowed, true);
  assert.equal(limiter.take("a").allowed, true);
  const blocked = limiter.take("a");
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterMs > 0 && blocked.retryAfterMs <= 1000);
  assert.equal(limiter.take("b").allowed, true, "不同 key 不应共享额度");
  clock = 1000;
  assert.equal(limiter.take("a").allowed, true, "一秒后应补回一个令牌");
});

test("perMinute=0 关闭限流，clear 可释放 key", () => {
  const disabled = createRateLimiter({ perMinute: 0 });
  for (let i = 0; i < 100; i++) assert.equal(disabled.take("a").allowed, true);
  let clock = 0;
  const limiter = createRateLimiter({ perMinute: 1, burst: 1, now: () => clock });
  assert.equal(limiter.take("a").allowed, true);
  assert.equal(limiter.take("a").allowed, false);
  limiter.clear("a");
  assert.equal(limiter.take("a").allowed, true);
  assert.equal(limiter.size, 1);
});
