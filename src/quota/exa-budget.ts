/**
 * Exa 月度赠金额度账本。
 *
 * Exa Starter 每月赠送固定金额（默认 $10），按 lite 档位计费；这里按自然月
 * 累计估算花费，达到上限后由路由跳过密钥通道，避免把免费额度用穿。
 * 账本只保存金额与次数，不包含查询、密钥或响应内容。
 */
import { readFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** lite 档位基础价：$4 / 1k 请求（含前 10 条结果）。 */
export const EXA_LITE_USD_PER_REQUEST = 0.004;
/** 超过 10 条结果的加价：$1 / 1k 结果。 */
export const EXA_EXTRA_RESULT_USD = 0.001;
/** Starter 计划的月度赠金。 */
export const DEFAULT_EXA_MONTHLY_USD = 10;
/** 账本上限：金额按分精度累计，避免浮点误差无限增长。 */
const MAX_USD = 10_000;

export interface ExaBudgetSnapshot {
	readonly month: string;
	readonly spentUsd: number;
	readonly calls: number;
	readonly limitUsd: number;
	readonly remainingUsd: number;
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
}

/** 自然月键（UTC）：跨月时自动归零。 */
export function monthKey(now: number): string {
	const date = new Date(now);
	return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** 单次请求的估算花费；非安全整数输入按 1 条结果处理。 */
export function estimateExaCostUsd(maxResults: number): number {
	const results = Number.isSafeInteger(maxResults) && maxResults > 0 ? maxResults : 1;
	const extra = Math.max(0, results - 10) * EXA_EXTRA_RESULT_USD;
	return Number((EXA_LITE_USD_PER_REQUEST + extra).toFixed(6));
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
	readonly clock?: () => number;
}): ExaBudget {
	const clock = options.clock ?? Date.now;
	const limitUsd = typeof options.limitUsd === "number" && Number.isFinite(options.limitUsd) && options.limitUsd >= 0
		? Math.min(options.limitUsd, MAX_USD)
		: DEFAULT_EXA_MONTHLY_USD;
	const path = join(options.stateDirectory, "exa-budget.json");
	let stored: Stored = { version: 1, month: monthKey(clock()), spentUsd: 0, calls: 0 };
	try {
		// 构造阶段只读不写：未真正发起付费请求时不产生任何文件系统副作用。
		const raw = JSON.parse(readFileSync(path, "utf8")) as Partial<Stored>;
		if (raw.version === 1 && typeof raw.month === "string") {
			stored = { version: 1, month: raw.month, spentUsd: clampUsd(raw.spentUsd), calls: typeof raw.calls === "number" && raw.calls >= 0 ? raw.calls : 0 };
		}
	} catch {
		// 首次运行、目录不可写或文件损坏：从当月零花费开始。
	}

	function current(): Stored {
		const month = monthKey(clock());
		if (stored.month !== month) stored = { version: 1, month, spentUsd: 0, calls: 0 };
		return stored;
	}

	async function persist(): Promise<void> {
		const value = current();
		const payload = JSON.stringify({ version: 1, month: value.month, spentUsd: Number(value.spentUsd.toFixed(6)), calls: value.calls });
		const temporary = `${path}.${process.pid}.tmp`;
		await mkdir(options.stateDirectory, { recursive: true, mode: 0o700 });
		await writeFile(temporary, payload, { mode: 0o600 });
		await rename(temporary, path);
	}

	return {
		snapshot(): ExaBudgetSnapshot {
			const value = current();
			const remaining = Math.max(0, limitUsd - value.spentUsd);
			return { month: value.month, spentUsd: Number(value.spentUsd.toFixed(6)), calls: value.calls, limitUsd, remainingUsd: Number(remaining.toFixed(6)) };
		},
		async record(maxResults: number): Promise<void> {
			const value = current();
			value.spentUsd = Math.min(MAX_USD, value.spentUsd + estimateExaCostUsd(maxResults));
			value.calls += 1;
			await persist();
		},
	};
}
