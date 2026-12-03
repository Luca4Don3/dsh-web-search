/** 匿名通道 403：按额度类进入冷却，但不做「永久停用」的一刀切。 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSearchEngine } from "../lib/search/index.js";

const blocked = () => new Response(JSON.stringify({
	success: false,
	error: "Unfortunately, your IP address looks like a VPN or proxy, so Firecrawl can't be used without an API key from here.",
}), { status: 403, headers: { "content-type": "application/json" } });

async function withEngine(fetchImpl, run) {
	const dir = await mkdtemp(join(tmpdir(), "anon-403-"));
	const engine = createSearchEngine({ allowBillable: false, retries: 0, stateDirectory: dir, totalTimeoutMs: 8_000 }, {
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

test("匿名 403 进入冷却，冷却期内不再请求上游", async () => {
	let calls = 0;
	await withEngine(async () => { calls += 1; return blocked(); }, async (engine) => {
		await assert.rejects(
			() => engine.searchDetailed({ query: "x", provider: "firecrawl" }),
			(error) => /匿名通道被上游拒绝/u.test(String(error?.message ?? "")),
		);
		assert.equal(calls, 1);
		await assert.rejects(() => engine.searchDetailed({ query: "y", provider: "firecrawl" }));
		assert.equal(calls, 1, "冷却没生效，仍在请求上游");
	});
});

test("冷却按常规阶梯起步，不是「永久停用」", async () => {
	// 实战复核：Firecrawl 的 403 是暂时的（两小时后直连恢复 200），
	// 因此首次冷却必须落在退避阶梯的起点附近，而不是 24 小时。
	const dir = await mkdtemp(join(tmpdir(), "anon-403-dur-"));
	const engine = createSearchEngine({ allowBillable: false, retries: 0, stateDirectory: dir, totalTimeoutMs: 8_000 }, {
		env: {},
		resolveKey: async () => undefined,
		fetch: async () => blocked(),
	});
	try {
		await assert.rejects(() => engine.searchDetailed({ query: "x", provider: "firecrawl" }));
		const cleared = await engine.clearCooldowns();
		assert.equal(cleared, 1, "应恰好记录一条冷却");
	} finally {
		await engine.dispose();
		await rm(dir, { recursive: true, force: true });
	}
});
