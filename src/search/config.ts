/** 搜索请求配置只读取一次，非法值不回显。 */
export interface SearchRequestConfig {
	retries: number;
	timeoutMs: number;
	/** 整次调用（所有通道、重试、退避等待与正文落盘合计）的总时间预算上限。 */
	totalTimeoutMs: number;
	/** 成功结果的内存缓存时长（毫秒，0 关闭）。 */
	cacheTtlMs: number;
	/** Exa 月度赠金额度（美元），0 表示不设上限。 */
	exaMonthlyBudgetUsd: number;
	/** Exa 每日计费上限（美元），0 表示不设上限；未设置时沿用默认值。 */
	exaDailyBudgetUsd?: number;
	/** 自建 SearXNG 根地址；未设置时不启用该提供方。 */
	searxngBaseUrl?: string;
	/** 匿名阶段是否启用对冲式并发；PI_WEB_SEARCH_ANONYMOUS_HEDGE=0 可关闭。 */
	anonymousHedge: boolean;
}

/** 布尔型环境变量：0/false/off/no 视为关闭，其余非空值视为开启。 */
function readBoolean(env: NodeJS.ProcessEnv, name: string, fallback: boolean): boolean {
	const raw = env[name];
	if (raw === undefined || raw.trim() === "") return fallback;
	return !/^(?:0|false|off|no)$/iu.test(raw.trim());
}

/** 金额型环境变量：只接受有限的非负数，非法值立即报错。 */
function readUsd(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
	const raw = env[name];
	if (raw === undefined || raw.trim() === "") return fallback;
	const value = Number(raw);
	if (!Number.isFinite(value) || value < 0 || value > 10_000) {
		throw new Error(`${name} 配置无效：必须是 0..10000 之间的数字`);
	}
	return value;
}

function readInteger(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number): number {
	const raw = env[name];
	if (raw === undefined || raw.trim() === "") return fallback;
	const value = Number(raw);
	if (!Number.isSafeInteger(value) || value < min || value > max) {
		throw new Error(`${name} 配置无效：必须是 ${min}..${max} 范围内的安全整数`);
	}
	return value;
}

export function readSearchRequestConfig(env: NodeJS.ProcessEnv = process.env): SearchRequestConfig {
	const hasDailyBudget = env.PI_WEB_SEARCH_EXA_DAILY_USD !== undefined && env.PI_WEB_SEARCH_EXA_DAILY_USD.trim() !== "";
	return {
		retries: readInteger(env, "PI_WEB_SEARCH_RETRIES", 1, 0, 3),
		// 与内核的接受范围保持一致：外层放行的值不应在内核处被二次拒绝。
		timeoutMs: readInteger(env, "PI_WEB_SEARCH_TIMEOUT_MS", 25_000, 100, 120_000),
		totalTimeoutMs: readInteger(env, "PI_WEB_SEARCH_TOTAL_TIMEOUT_MS", 90_000, 1_000, 600_000),
		cacheTtlMs: readInteger(env, "PI_WEB_SEARCH_CACHE_TTL_MS", 0, 0, 3_600_000),
		exaMonthlyBudgetUsd: readUsd(env, "PI_WEB_SEARCH_EXA_MONTHLY_USD", 10),
		...(hasDailyBudget ? { exaDailyBudgetUsd: readUsd(env, "PI_WEB_SEARCH_EXA_DAILY_USD", 1) } : {}),
		anonymousHedge: readBoolean(env, "PI_WEB_SEARCH_ANONYMOUS_HEDGE", true),
		...(typeof env.SEARXNG_URL === "string" && env.SEARXNG_URL.trim().length > 0 ? { searxngBaseUrl: env.SEARXNG_URL.trim() } : {}),
	};
}
