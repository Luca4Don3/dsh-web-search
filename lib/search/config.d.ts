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
export declare function readSearchRequestConfig(env?: NodeJS.ProcessEnv): SearchRequestConfig;
