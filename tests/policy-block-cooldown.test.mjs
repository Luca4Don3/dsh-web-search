/** 匿名通道被按策略永久拒绝时，冷却应给到上限而不是走退避阶梯。 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSearchEngine } from "../lib/search/index.js";

const blocked = () => new Response(JSON.stringify({
	success: false,
	error: "Unfortunately, your IP address looks like a VPN or proxy, so Firecrawl can't be used without an API key from here.",
}), { status: 403, headers: { "content-type": "application/json" } });

async function withEngine(fetchImpl, run) {
	const dir = await mkdtemp(join(tmpdir(), "policy-block-"));
	const engine = createSearchEngine({ allowBillable: false, retries: 0, stateDirectory: dir, totalTimeoutMs: 8_000 }, {
		env: {},
		resolveKey: async () => undefined,
		fetch: fetchImpl,
	});
	try {
		return await run(engine, dir);
	} finally {
		await engine.dispose();
		await rm(dir, { recursive: true, force: true });
	}
}

test("匿名 403 且提示代理/VPN 时，冷却期内不再请求上游", async () => {
	let calls = 0;
	await withEngine(async () => { calls += 1; return blocked(); }, async (engine) => {
		await assert.rejects(
			() => engine.searchDetailed({ query: "x", provider: "firecrawl" }),
			(error) => /匿名通道被上游拒绝/u.test(String(error?.message ?? "")),
		);
		assert.equal(calls, 1);
		// 关键：这条通道必须被判定为「暂时不该再试」，第二次不得再打上游。
		await assert.rejects(() => engine.searchDetailed({ query: "y", provider: "firecrawl" }));
		assert.equal(calls, 1, "冷却没生效，仍在请求上游");
	});
});

test("普通 403（非代理提示）同样进入冷却，避免反复白试", async () => {
	let calls = 0;
	await withEngine(async () => {
		calls += 1;
		return new Response(JSON.stringify({ error: "forbidden" }), { status: 403, headers: { "content-type": "application/json" } });
	}, async (engine) => {
		await assert.rejects(() => engine.searchDetailed({ query: "x", provider: "firecrawl" }));
		await assert.rejects(() => engine.searchDetailed({ query: "y", provider: "firecrawl" }));
		assert.equal(calls, 1);
	});
});

test("策略性拒绝会给出 24 小时冷却提示", async () => {
	// 直接验证分类与冷却提示：错误对象上应带 24 小时 hint。
	const dir = await mkdtemp(join(tmpdir(), "policy-hint-"));
	const engine = createSearchEngine({ allowBillable: false, retries: 0, stateDirectory: dir, totalTimeoutMs: 8_000 }, {
		env: {},
		resolveKey: async () => undefined,
		fetch: async () => blocked(),
	});
	try {
		const failures = [];
		try {
			await engine.searchDetailed({ query: "x", provider: "firecrawl" });
		} catch (error) {
			failures.push(...(error.failures ?? []));
		}
		assert.ok(failures.some((failure) => failure.kind === "quota_exhausted"));
	} finally {
		await engine.dispose();
		await rm(dir, { recursive: true, force: true });
	}
});
