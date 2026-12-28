/** GitHub 更新检查器测试：全部使用注入的假 fetch，不触网。 */
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const { createGithubUpdateChecker, GithubUpdateError } = await jiti.import(fileURLToPath(new URL("../src/hosts/github-update.ts", import.meta.url)));
const sha = "7fa2c75a05f64453ae0c413296a10b218b30b96a";
const manifest = JSON.stringify({ name: "dsh-web-search", version: "0.11.18" });

function response(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
function fetcher(calls, overrides = {}) {
  return async (url) => {
    calls.push(String(url));
    if (String(url).includes("/commits/main")) return response({ sha, html_url: "https://github.com/Luca4Don3/dsh-web-search/commit/" + sha, commit: { message: "feat(dsh): sync update card\n\ndetails", committer: { date: "2026-12-21T16:27:00Z" } } });
    if (String(url).includes("/contents/package.json")) return response({ encoding: "base64", content: Buffer.from(overrides.manifest ?? manifest).toString("base64") });
    return response({ message: "unexpected" }, 500);
  };
}

test("读取最新 commit 与 package.json，并缓存结果", async () => {
  const calls = [];
  let clock = 0;
  const checker = createGithubUpdateChecker({ fetch: fetcher(calls), now: () => clock, cacheTtlMs: 60_000 });
  const first = await checker.check();
  assert.equal(first.version, "0.11.18");
  assert.equal(first.commit, sha);
  assert.equal(first.spec, "github:Luca4Don3/dsh-web-search#" + sha);
  assert.equal(first.commitMessage, "feat(dsh): sync update card");
  assert.equal(calls.length, 2);
  clock = 10_000;
  const second = await checker.check();
  assert.equal(second, first);
  assert.equal(calls.length, 2, "TTL 内不应重复请求");
  await checker.check({ force: true });
  assert.equal(calls.length, 4, "force 应绕过缓存");
});

test("包名或版本不合法时拒绝，不把错误内容当作更新", async () => {
  const calls = [];
  const checker = createGithubUpdateChecker({ fetch: fetcher(calls, { manifest: JSON.stringify({ name: "other", version: "0.11.18" }) }) });
  await assert.rejects(checker.check(), (error) => error instanceof GithubUpdateError && error.code === "invalid_manifest");
});

test("GitHub 限流明确分类", async () => {
  const checker = createGithubUpdateChecker({ fetch: async () => response({ message: "rate limit" }, 403) });
  await assert.rejects(checker.check(), (error) => error instanceof GithubUpdateError && error.code === "rate_limited");
});

test("并发检查合并为单次上游请求", async () => {
  const calls = [];
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const base = fetcher(calls);
  const checker = createGithubUpdateChecker({
    fetch: async (url) => {
      if (String(url).includes("/commits/main")) await gate;
      return base(url);
    },
  });
  const first = checker.check();
  const second = checker.check();
  release();
  const [a, b] = await Promise.all([first, second]);
  assert.equal(a, b);
  assert.equal(calls.length, 2, "并发检查不应重复请求 GitHub API");
});

test("生命周期 signal（如 Cordis Fiber.signal）中止时会立即取消在途请求", async () => {
  const lifecycle = new AbortController();
  let fetchSignal;
  const checker = createGithubUpdateChecker({
    signal: lifecycle.signal,
    fetch: async (_url, init) => {
      fetchSignal = init.signal;
      return await new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
      });
    },
  });
  const pending = checker.check();
  lifecycle.abort();
  await assert.rejects(pending, (error) => error instanceof GithubUpdateError && error.code === "aborted");
  assert.equal(fetchSignal.aborted, true);
  // 生命周期已结束时，后续调用应直接拒绝且不再触发 fetch
  let called = false;
  const dead = createGithubUpdateChecker({
    signal: lifecycle.signal,
    fetch: async () => { called = true; return response({}); },
  });
  await assert.rejects(dead.check(), (error) => error instanceof GithubUpdateError && error.code === "aborted");
  assert.equal(called, false);
});

test("单次调用 signal 取消仅中断该等待者，不影响共享在途请求的其他调用方", async () => {
  const calls = [];
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const base = fetcher(calls);
  const checker = createGithubUpdateChecker({
    fetch: async (url) => {
      if (String(url).includes("/commits/main")) await gate;
      return base(url);
    },
  });
  const callerA = new AbortController();
  const pendingA = checker.check({ signal: callerA.signal });
  const pendingB = checker.check();
  callerA.abort();
  await assert.rejects(pendingA, (error) => error instanceof GithubUpdateError && error.code === "aborted");
  release();
  const resultB = await pendingB;
  assert.equal(resultB.version, "0.11.18");
  assert.equal(calls.length, 2);
});
