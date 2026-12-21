/** 传输失败分类的离线测试：只构造系统错误码，不发起网络请求。 */
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const { classifyTransportFailure } = await jiti.import(fileURLToPath(new URL("../../src/fetch/transport/failure.ts", import.meta.url)));
const { FetchError } = await jiti.import(fileURLToPath(new URL("../../src/fetch/errors.ts", import.meta.url)));

function failure(code, message = code) {
  return Object.assign(new Error(message), { code });
}

test("系统错误码映射为稳定的抓取分类", () => {
  const cases = [
    ["ENOTFOUND", "dns_failed"], ["EAI_AGAIN", "dns_failed"],
    ["ECONNREFUSED", "connection_refused"], ["ETIMEDOUT", "connection_timeout"],
    ["DEPTH_ZERO_SELF_SIGNED_CERT", "certificate_invalid"], ["ECONNRESET", "connection_interrupted"],
    ["ENETUNREACH", "network_unreachable"], ["EHOSTUNREACH", "network_unreachable"],
  ];
  for (const [code, kind] of cases) assert.equal(classifyTransportFailure(failure(code)).kind, kind, code);
});

test("未知错误与多个互不兼容的类别回退 network_error", () => {
  assert.equal(classifyTransportFailure(failure("EUNKNOWN")).kind, "network_error");
  const mixed = new AggregateError([failure("ENOTFOUND"), failure("ECONNREFUSED")]);
  assert.equal(classifyTransportFailure(mixed).kind, "network_error");
});

test("cause 链与双栈 AggregateError 采用更具体的类别", () => {
  const wrapped = new Error("fetch failed", { cause: failure("ECONNRESET") });
  assert.equal(classifyTransportFailure(wrapped).kind, "connection_interrupted");
  const dual = new AggregateError([failure("ENETUNREACH"), failure("ECONNREFUSED")]);
  assert.equal(classifyTransportFailure(dual).kind, "connection_refused");
});

test("消息带系统码，技术明细有界且不越过上限", () => {
  const result = classifyTransportFailure(failure("ECONNREFUSED", "x".repeat(2000)));
  assert.equal(result.kind, "connection_refused");
  assert.match(result.message, /ECONNREFUSED/u);
  assert.ok(result.message.length < 600);
  assert.ok(result.message.endsWith("…"));
});

test("可重试标记只覆盖临时传输故障", () => {
  assert.equal(new FetchError("x", "connection_timeout").retryable, true);
  assert.equal(new FetchError("x", "connection_interrupted").retryable, true);
  assert.equal(new FetchError("x", "dns_failed").retryable, false);
  assert.equal(new FetchError("x", "certificate_invalid").retryable, false);
});
