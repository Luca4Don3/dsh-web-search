/** 布尔型环境变量：0/false/off/no 视为关闭，其余非空值视为开启。 */
function readBoolean(env, name, fallback) {
    const raw = env[name];
    if (raw === undefined || raw.trim() === "")
        return fallback;
    return !/^(?:0|false|off|no)$/iu.test(raw.trim());
}
/** 金额型环境变量：只接受有限的非负数，非法值立即报错。 */
function readUsd(env, name, fallback) {
    const raw = env[name];
    if (raw === undefined || raw.trim() === "")
        return fallback;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0 || value > 10_000) {
        throw new Error(`${name} 配置无效：必须是 0..10000 之间的数字`);
    }
    return value;
}
function readInteger(env, name, fallback, min, max) {
    const raw = env[name];
    if (raw === undefined || raw.trim() === "")
        return fallback;
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < min || value > max) {
        throw new Error(`${name} 配置无效：必须是 ${min}..${max} 范围内的安全整数`);
    }
    return value;
}
export function readSearchRequestConfig(env = process.env) {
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
