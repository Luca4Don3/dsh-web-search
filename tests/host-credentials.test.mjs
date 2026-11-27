/** DSH 凭据域接线：插件页写入的 Exa key 经 ctx.credentials 解析，环境变量优先。 */
import assert from "node:assert/strict";
import { mkdir, mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { createPlugin, resolveHostKey } from "../lib/index.js";

async function directory() {
  await mkdir("state", { recursive: true });
  return mkdtemp(join(process.cwd(), "state", "test-"));
}

/** 最小宿主替身：web 注册表、凭据域与可观测的 Exa 请求。 */
function host(credentials, seen) {
  const providers = new Map();
  const ctx = {
    web: {
      registerSearchProvider(provider) { providers.set("search", provider); return () => {}; },
      registerFetchProvider(provider) { providers.set("fetch", provider); return () => {}; },
      config: { searchProvider: { get: () => "free-first" }, fetchProvider: { get: () => "local-first" } },
    },
    logger: { info() {}, warn() {} },
    effect() {},
    ...(credentials === undefined ? {} : { credentials }),
  };
  const fetch = async (url, init) => {
    if (String(url).includes("api.exa.ai")) {
      seen.push(init.headers["x-api-key"]);
      return new Response(JSON.stringify({
        results: [{ title: "凭据结果", url: "https://result.test/page", highlights: ["摘要"] }],
      }), { headers: { "content-type": "application/json" } });
    }
    return new Response("offline", { status: 503 });
  };
  return { ctx, providers, fetch };
}

test("凭据域中的 Exa key 进入 REST 请求头", async () => {
  const seen = [];
  const credentials = { resolve: async (ref) => ref === "EXA_API_KEY" ? { value: "exa-from-credentials" } : undefined };
  const { ctx, providers, fetch } = host(credentials, seen);
  createPlugin({ env: {}, fetch }).apply(ctx, { allowBillable: true, stateDirectory: await directory() });
  const result = await providers.get("search").search({ query: "凭据" });
  assert.equal(result.sources.length, 1);
  assert.deepEqual(seen, ["exa-from-credentials"]);
});

test("环境变量优先于凭据域，且不读取凭据", async () => {
  const seen = [];
  const refs = [];
  const credentials = { resolve: async (ref) => { refs.push(ref); return { value: "cred-key" }; } };
  const { ctx, providers, fetch } = host(credentials, seen);
  createPlugin({ env: { EXA_API_KEY: "env-key" }, fetch }).apply(ctx, { allowBillable: true, stateDirectory: await directory() });
  await providers.get("search").search({ query: "环境" });
  assert.deepEqual(seen, ["env-key"]);
  assert.equal(refs.includes("EXA_API_KEY"), false, "环境变量已提供 Exa key 时不应再读取凭据域");
});

test("凭据读取失败或缺失时保持匿名语义", async () => {
  assert.equal(await resolveHostKey({ credentials: { resolve: async () => { throw new Error("locked"); } } }, "exa", {}), undefined);
  assert.equal(await resolveHostKey({}, "exa", {}), undefined);
  assert.equal(await resolveHostKey({ credentials: { resolve: async () => ({ value: "  " }) } }, "exa", {}), undefined);
  assert.equal(await resolveHostKey({}, "exa", { EXA_API_KEY: "  env  " }), "env");
});
