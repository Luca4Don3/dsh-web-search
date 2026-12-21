/** 进程内按 key 的令牌桶限流；用于多会话/多用户共享 DSH 实例时限制联网调用。 */
export interface RateLimitOptions {
    /** 每分钟补充的令牌数；0 表示关闭限流。 */
    readonly perMinute: number;
    /** 突发容量；省略时取每分钟额度的 1/6，至少 1。 */
    readonly burst?: number;
    /** 可注入时钟，测试用。 */
    readonly now?: () => number;
}
export interface RateLimitDecision {
    readonly allowed: boolean;
    readonly retryAfterMs: number;
    readonly remaining: number;
}
export interface RateLimiter {
    take(key: string): RateLimitDecision;
    clear(key?: string): void;
    readonly size: number;
}
export declare function createRateLimiter(options: RateLimitOptions): RateLimiter;
