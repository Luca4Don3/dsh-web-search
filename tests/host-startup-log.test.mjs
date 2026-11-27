/** 启动诊断：注册成功的正向日志，以及日志故障不得影响注册与生命周期。 */
import assert from "node:assert/strict";
import { mkdir, mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { createPlugin } from "../lib/index.js";

async function directory() {
  await mkdir("state", { recursive: true });
  return mkdtemp(join(process.cwd(), "state", "test-"));
}

/** 最小宿主替身：只提供 apply 需要的注册、日志与副作用接口。 */
function createContext(logger, registered) {
  const ctx = {
    web: {
      registerSearchProvider(provider) { registered.push(provider.id); return () => registered.push(`-${provider.id}`); },
      registerFetchProvider(provider) { registered.push(provider.id); return () => registered.push(`-${provider.id}`); },
    },
    logger,
    cleanup: undefined,
    effect(execute) { ctx.cleanup = execute(); },
  };
  return ctx;
}

function candidate() {
  return createPlugin({ env: {}, fetch: async () => new Response("{}", { headers: { "content-type": "application/json" } }) });
}

test("注册成功后写入包含两个提供方 id 的启动日志", async () => {
  const messages = [];
  const registered = [];
  const ctx = createContext({ info: (message) => messages.push(message) }, registered);
  candidate().apply(ctx, { stateDirectory: await directory() });
  try {
    assert.deepEqual(registered, ["free-first", "local-first"]);
    assert.equal(messages.length, 1);
    assert.match(messages[0], /已注册/u);
    assert.match(messages[0], /free-first/u);
    assert.match(messages[0], /local-first/u);
  } finally { await ctx.cleanup?.(); }
});

test("日志服务缺失或写入抛错时注册照常完成", async () => {
  for (const logger of [undefined, {}, { info() { throw new Error("日志故障"); } }]) {
    const registered = [];
    const ctx = createContext(logger, registered);
    candidate().apply(ctx, { stateDirectory: await directory() });
    try {
      assert.deepEqual(registered, ["free-first", "local-first"]);
    } finally { await ctx.cleanup?.(); }
  }
});
