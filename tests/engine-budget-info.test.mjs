/** 额度快照接口：未启用状态目录时返回 undefined，启用了就带回金额与月份。 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSearchEngine } from "../lib/search/index.js";

test("未配置状态目录时没有额度快照", async () => {
	const engine = createSearchEngine({ allowBillable: true });
	assert.equal(engine.exaBudgetInfo(), undefined);
	await engine.dispose();
});

test("配置状态目录后给出本月上限与剩余", async () => {
	const dir = await mkdtemp(join(tmpdir(), "exa-budget-"));
	try {
		const engine = createSearchEngine({ allowBillable: true, stateDirectory: dir, exaMonthlyBudgetUsd: 10 });
		const info = engine.exaBudgetInfo();
		assert.ok(info !== undefined);
		assert.equal(info.limitUsd, 10);
		assert.equal(info.spentUsd, 0);
		assert.equal(info.remainingUsd, 10);
		assert.match(info.month, /^\d{4}-\d{2}$/u);
		await engine.dispose();
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
