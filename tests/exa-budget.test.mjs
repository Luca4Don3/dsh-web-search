/** Exa 月度赠金账本：跨月归零、上限跳过与成功记账；不访问网络与真实凭据。 */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { createSearchEngine } from "../lib/search/engine.js";
import { createExaBudget, estimateExaCostUsd, monthKey } from "../lib/quota/exa-budget.js";
import { tempDir } from "./helpers/temp.mjs";

const NOV = Date.UTC(2026, 10, 15);
const json = (body) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const exaBody = () => json({ results: [{ title: "Exa", url: "https://exa.example/page", highlights: ["摘要"] }] });

async function directory() {
	return tempDir(join(process.cwd(), ".temp/state"), "test-");
}

test("lite 单价与超量结果按分档估算", () => {
	assert.equal(estimateExaCostUsd(8), 0.004);
	assert.equal(estimateExaCostUsd(10), 0.004);
	assert.equal(estimateExaCostUsd(12), 0.006);
	assert.equal(estimateExaCostUsd(0), 0.004);
});

test("跨月自动归零并持久化金额与次数", async () => {
	const dir = await directory();
	let now = NOV;
	const budget = createExaBudget({ stateDirectory: dir, limitUsd: 10, clock: () => now });
	await budget.record(8);
	const snapshot = budget.snapshot();
	assert.equal(snapshot.month, "2026-11");
	assert.equal(snapshot.spentUsd, 0.004);
	assert.equal(snapshot.calls, 1);
	assert.equal(snapshot.remainingUsd, 9.996);

	now = Date.UTC(2026, 11, 1);
	const nextMonth = createExaBudget({ stateDirectory: dir, limitUsd: 10, clock: () => now });
	assert.equal(nextMonth.snapshot().month, "2026-12");
	assert.equal(nextMonth.snapshot().spentUsd, 0);
	assert.equal(nextMonth.snapshot().calls, 0);
	assert.equal(monthKey(now), "2026-12");
});

test("额度用尽时跳过 Exa 密钥通道，不发送任何 api.exa.ai 请求", async () => {
	const dir = await directory();
	await writeFile(join(dir, "exa-budget.json"), JSON.stringify({ version: 1, month: "2026-11", spentUsd: 10, calls: 2500 }));
	const calls = [];
	const engine = createSearchEngine({ allowBillable: true, retries: 0, stateDirectory: dir, exaMonthlyBudgetUsd: 10 }, {
		clock: () => NOV,
		resolveKey: async (provider) => provider === "exa" ? "exa-key" : undefined,
		fetch: async (url) => {
			calls.push(String(url));
			if (String(url).includes("api.exa.ai")) return exaBody();
			return new Response("offline", { status: 503 });
		},
	});
	try {
		await assert.rejects(engine.search({ query: "额度" }), (error) => error.code === "SEARCH_FAILED");
		assert.equal(calls.some((url) => url.includes("api.exa.ai")), false);
	} finally { await engine.dispose(); }
});

test("成功的 Exa lite 请求写入账本", async () => {
	const dir = await directory();
	const engine = createSearchEngine({ allowBillable: true, retries: 0, stateDirectory: dir }, {
		clock: () => NOV,
		resolveKey: async (provider) => provider === "exa" ? "exa-key" : undefined,
		fetch: async (url) => String(url).includes("api.exa.ai") ? exaBody() : new Response("offline", { status: 503 }),
	});
	try {
		const result = await engine.search({ query: "记账" });
		assert.equal(result.sources.length, 1);
	} finally { await engine.dispose(); }
	const stored = JSON.parse(await readFile(join(dir, "exa-budget.json"), "utf8"));
	assert.equal(stored.month, "2026-11");
	assert.equal(stored.calls, 1);
	assert.equal(stored.spentUsd, 0.004);
});

test("同进程并发记账不互踩临时文件，总次数与金额准确落盘", async () => {
	const dir = await directory();
	const budget = createExaBudget({ stateDirectory: dir, limitUsd: 10, dailyLimitUsd: 1, clock: () => NOV });
	await Promise.all([budget.record(8), budget.record(8), budget.record(10), budget.record(12)]);
	const stored = JSON.parse(await readFile(join(dir, "exa-budget.json"), "utf8"));
	assert.equal(stored.calls, 4);
	assert.equal(stored.spentUsd, 0.018);
	assert.equal(stored.spentTodayUsd, 0.018);
});
