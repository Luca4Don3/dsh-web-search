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

/** 防止大量不同会话把内存撑大；超出时淘汰最早建立的桶。 */
const MAX_KEYS = 4096;

export function createRateLimiter(options: RateLimitOptions): RateLimiter {
	const perMinute = Number.isFinite(options.perMinute) && options.perMinute > 0 ? Math.floor(options.perMinute) : 0;
	const burst = Math.max(1, Math.floor(options.burst ?? Math.max(1, Math.ceil(perMinute / 6))));
	const now = options.now ?? Date.now;
	const buckets = new Map<string, { tokens: number; at: number }>();
	if (perMinute === 0) {
		return { take: () => ({ allowed: true, retryAfterMs: 0, remaining: burst }), clear() {}, get size() { return 0; } };
	}
	const refillPerMs = perMinute / 60_000;
	return {
		take(key: string): RateLimitDecision {
			const timestamp = now();
			let bucket = buckets.get(key);
			if (bucket === undefined) {
				if (buckets.size >= MAX_KEYS) {
					const oldest = buckets.keys().next().value;
					if (oldest !== undefined) buckets.delete(oldest);
				}
				bucket = { tokens: burst, at: timestamp };
				buckets.set(key, bucket);
			} else {
				const elapsed = Math.max(0, timestamp - bucket.at);
				bucket.tokens = Math.min(burst, bucket.tokens + elapsed * refillPerMs);
				bucket.at = timestamp;
			}
			if (bucket.tokens < 1) {
				return { allowed: false, retryAfterMs: Math.ceil((1 - bucket.tokens) / refillPerMs), remaining: Math.floor(bucket.tokens) };
			}
			bucket.tokens -= 1;
			return { allowed: true, retryAfterMs: 0, remaining: Math.floor(bucket.tokens) };
		},
		clear(key?: string): void {
			if (key === undefined) buckets.clear();
			else buckets.delete(key);
		},
		get size() { return buckets.size; },
	};
}
