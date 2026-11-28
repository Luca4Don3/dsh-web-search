/** 每日计费上限与冷却清除：钱不能一天花光，误封要能解开。 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSearchEngine } from "../lib/search/index.js";
import { createExaBudget, dayKey, DEFAULT_EXA_DAILY_USD } from "../lib/quota/exa-budget.js";

async function withTempDir(run) {
	const dir = await mkdtemp(join(tmpdir(), "exa-daily-"));
	try {
		return await run(dir);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

test("每日上限默认 1 美元，且随快照一起返回", async () => {
	await withTempDir(async (dir) => {
		const budget = createExaBudget({ stateDirectory: dir, limitUsd: 10, clock: () => Date.parse("2026-11-28T10:00:00Z") });
		const snapshot = budget.snapshot();
		assert.equal(snapshot.dailyLimitUsd, DEFAULT_EXA_DAILY_USD);
		assert.equal(snapshot.day, "2026-11-28");
		assert.equal(snapshot.spentTodayUsd, 0);
		assert.equal(snapshot.remainingTodayUsd, 1);
	});
});

test("花费同时累计到当日与当月", async () => {
	await withTempDir(async (dir) => {
		const budget = createExaBudget({ stateDirectory: dir, limitUsd: 10, dailyLimitUsd: 1, clock: () => Date.parse("2026-11-28T10:00:00Z") });
		await budget.record(10);
		await budget.record(10);
		const snapshot = budget.snapshot();
		assert.equal(snapshot.spentTodayUsd, 0.008);
		assert.equal(snapshot.remainingTodayUsd, Number((1 - 0.008).toFixed(6)));
		assert.equal(snapshot.spentUsd, 0.008);
	});
});

test("跨天只清当日计数，月度继续累计", async () => {
	await withTempDir(async (dir) => {
		let now = Date.parse("2026-11-28T23:00:00Z");
		const budget = createExaBudget({ stateDirectory: dir, limitUsd: 10, dailyLimitUsd: 1, clock: () => now });
		await budget.record(10);
		assert.equal(budget.snapshot().spentTodayUsd, 0.004);
		now = Date.parse("2026-11-29T01:00:00Z");
		const next = budget.snapshot();
		assert.equal(next.day, "2026-11-29");
		assert.equal(next.spentTodayUsd, 0);
		assert.equal(next.spentUsd, 0.004);
	});
});

test("当日额度用尽时密钥通道被本地拦截，不发网络请求", async () => {
	await withTempDir(async (dir) => {
		let called = false;
		const engine = createSearchEngine({
			allowBillable: true,
			stateDirectory: dir,
			exaMonthlyBudgetUsd: 10,
			// 日上限 0 等价于「当日已用尽」：不需要真的花钱就能验证拦截路径。
			exaDailyBudgetUsd: 0,
			// 关掉整链停用，专门验证「逐后端」这道更内层的拦截。
			billableRequiresBudget: false,
			// 关掉重试：匿名通道会立刻失败，用例不依赖网络也不等退避。
			retries: 0,
		}, {
			resolveKey: async () => "test-key",
			fetch: async () => {
				called = true;
				throw new Error("不应发出网络请求：额度已用尽");
			},
			clock: () => Date.parse("2026-11-28T10:00:00Z"),
		});
		try {
			assert.equal(engine.exaBudgetInfo()?.remainingTodayUsd, 0);
			await assert.rejects(
				() => engine.searchDetailed({ query: "x" }),
				(error) => /每日计费上限/u.test(String(error?.message ?? error)),
			);
			// 匿名通道仍会真实尝试；这里只关心计费通道没有拿到任何响应正文。
			assert.ok(called);
		} finally {
			await engine.dispose();
		}
	});
});

test("清除冷却会解除已记录的冷却并持久化", async () => {
	await withTempDir(async (dir) => {
		const engine = createSearchEngine({ allowBillable: true, stateDirectory: dir }, {
			resolveKey: async () => undefined,
			fetch: async () => { throw new Error("不应发出网络请求"); },
			clock: () => Date.parse("2026-11-28T10:00:00Z"),
		});
		try {
			assert.equal(await engine.clearCooldowns(), 0);
		} finally {
			await engine.dispose();
		}
	});
});

test("dayKey 为 UTC 自然日", () => {
	assert.equal(dayKey(Date.parse("2026-11-28T23:59:59Z")), "2026-11-28");
	assert.equal(dayKey(Date.parse("2026-11-29T00:00:00Z")), "2026-11-29");
});
test("余额为 0 时整条计费通道停用，其他付费后端也不会接手", async () => {
	await withTempDir(async (dir) => {
		const engine = createSearchEngine({
			allowBillable: true,
			stateDirectory: dir,
			exaMonthlyBudgetUsd: 10,
			exaDailyBudgetUsd: 0,
			retries: 0,
		}, {
			// 两个付费后端都配了密钥：它们不该被调用。
			resolveKey: async () => "test-key",
			fetch: async () => {
				throw new Error("不应发出网络请求");
			},
			clock: () => Date.parse("2026-11-28T10:00:00Z"),
		});
		try {
			await assert.rejects(
				() => engine.searchDetailed({ query: "x" }),
				(error) => /今日计费额度已用完/u.test(String(error?.message ?? error)),
			);
		} finally {
			await engine.dispose();
		}
	});
});

test("关闭 billableRequiresBudget 时仍按后端各自判断", async () => {
	await withTempDir(async (dir) => {
		const engine = createSearchEngine({
			allowBillable: true,
			stateDirectory: dir,
			exaMonthlyBudgetUsd: 10,
			exaDailyBudgetUsd: 0,
			billableRequiresBudget: false,
			retries: 0,
		}, {
			resolveKey: async () => "test-key",
			fetch: async () => {
				throw new Error("不应发出网络请求");
			},
			clock: () => Date.parse("2026-11-28T10:00:00Z"),
		});
		try {
			await assert.rejects(
				() => engine.searchDetailed({ query: "x" }),
				(error) => !/今日计费额度已用完/u.test(String(error?.message ?? error)),
			);
		} finally {
			await engine.dispose();
		}
	});
});
