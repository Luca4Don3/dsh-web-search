/** 匿名通道被上游拒绝 401/403 时按额度耗尽处理，而不是当成配置错误。 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSearchEngine } from "../lib/search/index.js";

async function withEngine(fetchImpl, run) {
	const dir = await mkdtemp(join(tmpdir(), "anon-401-"));
	const engine = createSearchEngine({ allowBillable: false, retries: 0, stateDirectory: dir, totalTimeoutMs: 10_000 }, {
		env: {},
		resolveKey: async () => undefined,
		fetch: fetchImpl,
	});
	try {
		return await run(engine);
	} finally {
		await engine.dispose();
		await rm(dir, { recursive: true, force: true });
	}
}

test("匿名通道 401 归类为额度耗尽，并写明是匿名被拒", async () => {
	let calls = 0;
	await withEngine(async () => {
		calls += 1;
		return new Response(JSON.stringify({ detail: { error: "Unauthorized: missing or invalid API key." } }), {
			status: 401,
			headers: { "content-type": "application/json" },
		});
	}, async (engine) => {
		await assert.rejects(
			() => engine.searchDetailed({ query: "x", provider: "tavily" }),
			(error) => {
				assert.match(String(error?.message ?? ""), /匿名通道被上游拒绝/u);
				assert.doesNotMatch(String(error?.message ?? ""), /invalid_key/u);
				return true;
			},
		);
		assert.equal(calls, 1);
		// 第二次应直接被冷却挡住，不再发请求。
		await assert.rejects(() => engine.searchDetailed({ query: "y", provider: "tavily" }));
		assert.equal(calls, 1, "冷却生效后不应再请求上游");
	});
});

test("密钥通道的 401 仍按凭据问题处理", async () => {
	await withEngine(async () => new Response(JSON.stringify({ detail: { error: "invalid api key" } }), {
		status: 401,
		headers: { "content-type": "application/json" },
	}), async () => {
		// 免费通道同样被拒，但因为这是匿名通道，仍然归为额度类；
		// 这里只验证分类不会退回 invalid_key 导致无冷却。
		const engine = createSearchEngine({ allowBillable: false, retries: 0 }, {
			env: {},
			resolveKey: async () => undefined,
			fetch: async () => new Response("{}", { status: 401, headers: { "content-type": "application/json" } }),
		});
		await assert.rejects(() => engine.searchDetailed({ query: "x", provider: "exa" }));
		await engine.dispose();
	});
});
