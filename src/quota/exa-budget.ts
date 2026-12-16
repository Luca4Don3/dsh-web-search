/**
 * Exa 月度赠金额度账本。
 *
 * Exa Starter 每月赠送固定金额（默认 $10），按 lite 档位计费；这里按自然月
 * 累计估算花费，达到上限后由路由跳过密钥通道，避免把免费额度用穿。
 * 账本只保存金额与次数，不包含查询、密钥或响应内容。
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** lite 档位基础价：$4 / 1k 请求（含前 10 条结果）。 */
export const EXA_LITE_USD_PER_REQUEST = 0.004;
/** 超过 10 条结果的加价：$1 / 1k 结果。 */
export const EXA_EXTRA_RESULT_USD = 0.001;
/** Starter 计划的月度赠金。 */
export const DEFAULT_EXA_MONTHLY_USD = 10;
/** 每日计费上限：月度赠金是一次性的，长冷却会把它在短时间内吃光。 */
export const DEFAULT_EXA_DAILY_USD = 1;
/** 账本上限：金额按分精度累计，避免浮点误差无限增长。 */
const MAX_USD = 10_000;

export interface ExaBudgetSnapshot {
	readonly month: string;
	readonly spentUsd: number;
	readonly calls: number;
	readonly limitUsd: number;
	readonly remainingUsd: number;
	/** UTC 日期键，跨天时当日花费自动归零。 */
	readonly day: string;
	readonly dailyLimitUsd: number;
	readonly spentTodayUsd: number;
	readonly remainingTodayUsd: number;
}

export interface ExaBudget {
	snapshot(): ExaBudgetSnapshot;
	/** 记录一次成功的 lite 请求；写盘失败只影响持久化，不影响内存计数。 */
	record(maxResults: number): Promise<void>;
}

interface Stored {
	version: 1;
	month: string;
	spentUsd: number;
	calls: number;
	day?: string;
	spentTodayUsd?: number;
	callsToday?: number;
}

/** 自然月键（UTC）：跨月时自动归零。 */
export function monthKey(now: number): string {
	const date = new Date(now);
	return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** 自然日键（UTC）：跨天时当日花费自动归零。 */
export function dayKey(now: number): string {
	return new Date(now).toISOString().slice(0, 10);
}

/** 单次请求的估算花费；非安全整数输入按 1 条结果处理。 */
export function estimateExaCostUsd(maxResults: number): number {
	const results = Number.isSafeInteger(maxResults) && maxResults > 0 ? maxResults : 1;
	const extra = Math.max(0, results - 10) * EXA_EXTRA_RESULT_USD;
	return Number((EXA_LITE_USD_PER_REQUEST + extra).toFixed(6));
}

/** 月度上限为 0 表示不设上限；大于 0 且剩余为 0 时才算耗尽。 */
export function isExaMonthlyExhausted(snapshot: Pick<ExaBudgetSnapshot, "limitUsd" | "remainingUsd">): boolean {
	return snapshot.limitUsd > 0 && snapshot.remainingUsd <= 0;
}

/** 每日上限为 0 表示不设上限；大于 0 且剩余为 0 时才算耗尽。 */
export function isExaDailyExhausted(snapshot: Pick<ExaBudgetSnapshot, "dailyLimitUsd" | "remainingTodayUsd">): boolean {
	return snapshot.dailyLimitUsd > 0 && snapshot.remainingTodayUsd <= 0;
}

function clampUsd(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.min(value, MAX_USD) : 0;
}

/**
 * 创建账本；目录不可写时退化为内存账本（当月仍然生效，重启后清零）。
 *
 * @param options - 状态目录、月度上限与时钟。
 */
export function createExaBudget(options: {
	readonly stateDirectory: string;
	readonly limitUsd?: number;
	readonly dailyLimitUsd?: number;
	readonly clock?: () => number;
}): ExaBudget {
	const clock = options.clock ?? Date.now;
	const limitUsd = typeof options.limitUsd === "number" && Number.isFinite(options.limitUsd) && options.limitUsd >= 0
		? Math.min(options.limitUsd, MAX_USD)
		: DEFAULT_EXA_MONTHLY_USD;
	const dailyLimitUsd = typeof options.dailyLimitUsd === "number" && Number.isFinite(options.dailyLimitUsd) && options.dailyLimitUsd >= 0
		? Math.min(options.dailyLimitUsd, MAX_USD)
		: DEFAULT_EXA_DAILY_USD;
	const path = join(options.stateDirectory, "exa-budget.json");
	let stored: Stored = { version: 1, month: monthKey(clock()), spentUsd: 0, calls: 0, day: dayKey(clock()), spentTodayUsd: 0, callsToday: 0 };
	try {
		// 构造阶段只读不写：未真正发起付费请求时不产生任何文件系统副作用。
		const raw = JSON.parse(readFileSync(path, "utf8")) as Partial<Stored>;
		if (raw.version === 1 && typeof raw.month === "string") {
			stored = {
				version: 1,
				month: raw.month,
				spentUsd: clampUsd(raw.spentUsd),
				calls: typeof raw.calls === "number" && raw.calls >= 0 ? raw.calls : 0,
				day: typeof raw.day === "string" ? raw.day : dayKey(clock()),
				spentTodayUsd: clampUsd(raw.spentTodayUsd),
				callsToday: typeof raw.callsToday === "number" && raw.callsToday >= 0 ? raw.callsToday : 0,
			};
		}
	} catch {
		// 首次运行、目录不可写或文件损坏：从当月零花费开始。
	}

	function current(): Stored {
		const now = clock();
		const month = monthKey(now);
		const day = dayKey(now);
		if (stored.month !== month) stored = { version: 1, month, spentUsd: 0, calls: 0, day, spentTodayUsd: 0, callsToday: 0 };
		// 跨天只清当日计数，月度累计继续累加。
		if (stored.day !== day) stored = { ...stored, day, spentTodayUsd: 0, callsToday: 0 };
		return stored;
	}

	let persistTail: Promise<unknown> = Promise.resolve();

	async function persistOnce(): Promise<void> {
		const value = current();
		const payload = JSON.stringify({
			version: 1,
			month: value.month,
			spentUsd: Number(value.spentUsd.toFixed(6)),
			calls: value.calls,
			day: value.day,
			spentTodayUsd: Number((value.spentTodayUsd ?? 0).toFixed(6)),
			callsToday: value.callsToday ?? 0,
		});
		const temporary = `${path}.${process.pid}-${randomBytes(8).toString("hex")}.tmp`;
		await mkdir(options.stateDirectory, { recursive: true, mode: 0o700 });
		try {
			await writeFile(temporary, payload, { mode: 0o600 });
			await rename(temporary, path);
		} catch (error) {
			await unlink(temporary).catch(() => undefined);
			throw error;
		}
	}

	function persist(): Promise<void> {
		const next = persistTail.then(persistOnce, persistOnce);
		persistTail = next.catch(() => undefined);
		return next;
	}

	return {
		snapshot(): ExaBudgetSnapshot {
			const value = current();
			const spentToday = value.spentTodayUsd ?? 0;
			// 上限为 0 表示不设上限；字段仍保持有限非负数以兼容 JSON 路由，是否耗尽由
			// isExaMonthlyExhausted / isExaDailyExhausted 统一判定。
			const remaining = limitUsd === 0 ? 0 : Math.max(0, limitUsd - value.spentUsd);
			const remainingToday = dailyLimitUsd === 0 ? 0 : Math.max(0, dailyLimitUsd - spentToday);
			return {
				month: value.month,
				spentUsd: Number(value.spentUsd.toFixed(6)),
				calls: value.calls,
				limitUsd,
				remainingUsd: Number(remaining.toFixed(6)),
				day: value.day ?? dayKey(clock()),
				dailyLimitUsd,
				spentTodayUsd: Number(spentToday.toFixed(6)),
				remainingTodayUsd: Number(remainingToday.toFixed(6)),
			};
		},
		async record(maxResults: number): Promise<void> {
			const value = current();
			const cost = estimateExaCostUsd(maxResults);
			value.spentUsd = Math.min(MAX_USD, value.spentUsd + cost);
			value.spentTodayUsd = Math.min(MAX_USD, (value.spentTodayUsd ?? 0) + cost);
			value.calls += 1;
			value.callsToday = (value.callsToday ?? 0) + 1;
			await persist();
		},
	};
}
