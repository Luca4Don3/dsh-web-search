/** lite 档位基础价：$4 / 1k 请求（含前 10 条结果）。 */
export declare const EXA_LITE_USD_PER_REQUEST = 0.004;
/** 超过 10 条结果的加价：$1 / 1k 结果。 */
export declare const EXA_EXTRA_RESULT_USD = 0.001;
/** Starter 计划的月度赠金。 */
export declare const DEFAULT_EXA_MONTHLY_USD = 10;
/** 每日计费上限：月度赠金是一次性的，长冷却会把它在短时间内吃光。 */
export declare const DEFAULT_EXA_DAILY_USD = 1;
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
/** 自然月键（UTC）：跨月时自动归零。 */
export declare function monthKey(now: number): string;
/** 自然日键（UTC）：跨天时当日花费自动归零。 */
export declare function dayKey(now: number): string;
/** 单次请求的估算花费；非安全整数输入按 1 条结果处理。 */
export declare function estimateExaCostUsd(maxResults: number): number;
/** 月度上限为 0 表示不设上限；大于 0 且剩余为 0 时才算耗尽。 */
export declare function isExaMonthlyExhausted(snapshot: Pick<ExaBudgetSnapshot, "limitUsd" | "remainingUsd">): boolean;
/** 每日上限为 0 表示不设上限；大于 0 且剩余为 0 时才算耗尽。 */
export declare function isExaDailyExhausted(snapshot: Pick<ExaBudgetSnapshot, "dailyLimitUsd" | "remainingTodayUsd">): boolean;
/**
 * 创建账本；目录不可写时退化为内存账本（当月仍然生效，重启后清零）。
 *
 * @param options - 状态目录、月度上限与时钟。
 */
export declare function createExaBudget(options: {
    readonly stateDirectory: string;
    readonly limitUsd?: number;
    readonly dailyLimitUsd?: number;
    readonly clock?: () => number;
}): ExaBudget;
