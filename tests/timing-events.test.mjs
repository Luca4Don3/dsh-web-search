/** 通道计时诊断：只观察，不影响搜索；关闭时零开销。 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSearchEngine } from "../lib/search/index.js";

const mcpOk = () => new Response(JSON.stringify({
	result: { content: [{ type: "text", text: "标题\nURL: https://example.test" }] },
}), { status: 200, headers: { "content-type": "application/json" } });

async function withEngine(deps, run) {
	const dir = await mkdtemp(join(tmpdir(), "timing-"));
	const engine = createSearchEngine({ allowBillable: false, retries: 0, stateDirectory: dir }, {
		env: {},
		resolveKey: async () => undefined,
		...deps,
	});
	try {
		return await run(engine);
	} finally {
		await engine.dispose();
		await rm(dir, { recursive: true, force: true });
	}
}

test("每次尝试都会给出 start 与 ok，并带上通道与耗时", async () => {
	const events = [];
	await withEngine({ onTiming: (event) => events.push(event), fetch: async () => mcpOk() }, async (engine) => {
		const result = await engine.searchAnnotated({ query: "x" });
		assert.equal(result.backend, "exa");
	});
	assert.equal(events[0].phase, "start");
	assert.equal(events[0].backend, "exa");
	assert.equal(events[0].channel, "free");
	// start 事件紧贴起始时刻，允许 1–2ms 的调度误差。
	assert.ok(events[0].elapsedMs >= 0 && events[0].elapsedMs < 50, `start 耗时异常：${events[0].elapsedMs}`);
	const last = events.at(-1);
	// 同一次搜索的事件必须带同一个 run 标识，否则并发日志无法归组。
	const runIds = new Set(events.map((event) => event.runStartedAtMs));
	assert.equal(runIds.size, 1);
	assert.equal(typeof [...runIds][0], "number");
	assert.equal(last.phase, "ok");
	assert.ok(last.elapsedMs >= 0);
	assert.ok(last.atMs >= 0);
});

test("失败时给出 error 与分类", async () => {
	const events = [];
	await withEngine({ onTiming: (event) => events.push(event), fetch: async () => new Response("boom", { status: 500 }) }, async (engine) => {
		await assert.rejects(() => engine.searchDetailed({ query: "x" }));
	});
	const failures = events.filter((event) => event.phase === "error");
	assert.ok(failures.length > 0);
	assert.ok(failures.every((event) => typeof event.kind === "string"));
});

test("回调自己抛错不会影响搜索", async () => {
	await withEngine({ onTiming: () => { throw new Error("诊断炸了"); }, fetch: async () => mcpOk() }, async (engine) => {
		const result = await engine.searchAnnotated({ query: "x" });
		assert.equal(result.backend, "exa");
	});
});

test("不注册回调时行为不变", async () => {
	await withEngine({ fetch: async () => mcpOk() }, async (engine) => {
		const result = await engine.searchAnnotated({ query: "x" });
		assert.equal(result.channel, "free");
	});
});
