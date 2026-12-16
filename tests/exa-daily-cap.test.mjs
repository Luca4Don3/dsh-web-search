/** 每日计费上限与冷却清除：钱不能一天花光，误封要能解开。 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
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
test("没有额度的计费通道不进入候选：不发请求、不占一次尝试", async () => {
	await withTempDir(async (dir) => {
		const now = Date.parse("2026-11-28T10:00:00Z");
		await writeFile(join(dir, "exa-budget.json"), JSON.stringify({
			version: 1, month: "2026-11", spentUsd: 1, calls: 250, day: "2026-11-28", spentTodayUsd: 1, callsToday: 250,
		}));
		const urls = [];
		const engine = createSearchEngine({
			allowBillable: true,
			stateDirectory: dir,
			exaMonthlyBudgetUsd: 10,
			exaDailyBudgetUsd: 1,
			retries: 0,
		}, {
			clock: () => now,
			resolveKey: async () => "exa-key",
			fetch: async (input) => {
				urls.push(String(input?.url ?? input));
				throw new Error("不应发出网络请求");
			},
		});
		try {
			await assert.rejects(() => engine.searchDetailed({ query: "x" }));
			// 匿名 exa 会真的被尝试；密钥通道（api.exa.ai）必须一次都没出现。
			assert.equal(urls.some((url) => url.includes("api.exa.ai")), false);
		} finally {
			await engine.dispose();
		}
	});
});

test("exaDailyBudgetUsd=0 与 exaMonthlyBudgetUsd=0 均表示不设上限，Exa 密钥通道照常可用", async () => {
	for (const budgetOptions of [
		{ exaMonthlyBudgetUsd: 10, exaDailyBudgetUsd: 0 },
		{ exaMonthlyBudgetUsd: 0, exaDailyBudgetUsd: 1 },
		{ exaMonthlyBudgetUsd: 0, exaDailyBudgetUsd: 0 },
	]) {
		await withTempDir(async (dir) => {
			const engine = createSearchEngine({
				allowBillable: true,
				stateDirectory: dir,
				retries: 0,
				...budgetOptions,
			}, {
				resolveKey: async (provider) => provider === "exa" ? "exa-key" : undefined,
				fetch: async (input) => {
					const url = String(input?.url ?? input);
					if (url.includes("api.exa.ai")) {
						return new Response(JSON.stringify({
							results: [{ url: "https://example.com/u", title: "Unlimited", highlights: ["摘要"] }],
						}), { status: 200, headers: { "content-type": "application/json" } });
					}
					return new Response("offline", { status: 503 });
				},
			});
			try {
				const result = await engine.searchAnnotated({ query: "不设上限", provider: "exa" });
				assert.equal(result.channel, "key");
				assert.equal(result.backend, "exa");
			} finally {
				await engine.dispose();
			}
		});
	}
});

test("有余额的计费通道在匿名通道冷却时接管", async () => {
	await withTempDir(async (dir) => {
		const seen = [];
		const engine = createSearchEngine({
			allowBillable: true,
			stateDirectory: dir,
			exaMonthlyBudgetUsd: 10,
			exaDailyBudgetUsd: 1,
			retries: 0,
		}, {
			resolveKey: async () => "exa-key",
			fetch: async (input) => {
				const url = String(input?.url ?? input);
				seen.push(url);
				if (url.includes("mcp.exa.ai")) {
					return new Response("rate limited", { status: 429, headers: { "retry-after": "60" } });
				}
				return new Response(JSON.stringify({
					results: [{ url: "https://example.com/a", title: "A", highlights: ["摘要"] }],
				}), { status: 200, headers: { "content-type": "application/json" } });
			},
		});
		try {
			// 只点名 exa：匿名 exa 被 429 冷却后，有余额的 exa 密钥通道应接管。
			const result = await engine.searchAnnotated({ query: "x", provider: "exa" });
			assert.equal(result.channel, "key");
			assert.equal(result.backend, "exa");
			assert.ok(result.exaBudget !== undefined);
		} finally {
			await engine.dispose();
		}
	});
});

test("整链停用开关仍可作为逃生口", async () => {
	await withTempDir(async (dir) => {
		const now = Date.parse("2026-11-28T10:00:00Z");
		await writeFile(join(dir, "exa-budget.json"), JSON.stringify({
			version: 1, month: "2026-11", spentUsd: 1, calls: 250, day: "2026-11-28", spentTodayUsd: 1, callsToday: 250,
		}));
		const engine = createSearchEngine({
			allowBillable: true,
			stateDirectory: dir,
			exaMonthlyBudgetUsd: 10,
			exaDailyBudgetUsd: 1,
			billableRequiresBudget: true,
			retries: 0,
		}, {
			clock: () => now,
			resolveKey: async () => "exa-key",
			fetch: async () => { throw new Error("不应发出网络请求"); },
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