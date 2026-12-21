/** 进程内按 key 的令牌桶限流；用于多会话/多用户共享 DSH 实例时限制联网调用。 */
/** 防止大量不同会话把内存撑大；超出时淘汰最早建立的桶。 */
const MAX_KEYS = 4096;
export function createRateLimiter(options) {
    const perMinute = Number.isFinite(options.perMinute) && options.perMinute > 0 ? Math.floor(options.perMinute) : 0;
    const burst = Math.max(1, Math.floor(options.burst ?? Math.max(1, Math.ceil(perMinute / 6))));
    const now = options.now ?? Date.now;
    const buckets = new Map();
    if (perMinute === 0) {
        return { take: () => ({ allowed: true, retryAfterMs: 0, remaining: burst }), clear() { }, get size() { return 0; } };
    }
    const refillPerMs = perMinute / 60_000;
    return {
        take(key) {
            const timestamp = now();
            let bucket = buckets.get(key);
            if (bucket === undefined) {
                if (buckets.size >= MAX_KEYS) {
                    const oldest = buckets.keys().next().value;
                    if (oldest !== undefined)
                        buckets.delete(oldest);
                }
                bucket = { tokens: burst, at: timestamp };
                buckets.set(key, bucket);
            }
            else {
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
        clear(key) {
            if (key === undefined)
                buckets.clear();
            else
                buckets.delete(key);
        },
        get size() { return buckets.size; },
    };
}
