/**
 * 搜索内核与宿主之间的结构化契约。
 *
 * 这里刻意不依赖 DSH 的 `WebSearchRequest`，也不依赖 Pi 的 TypeBox 参数，
 * 让同一份内核可以在两个宿主中复用，并保持离线可测。
 */
export declare const PROVIDERS: readonly ["exa", "tavily", "parallel", "firecrawl", "serpapi", "tinyfish", "searxng"];
export type ProviderId = (typeof PROVIDERS)[number];
/** TinyFish 与 SearXNG 只有匿名通道，永远不会解析凭据。 */
export type KeyProviderId = Exclude<ProviderId, "tinyfish" | "searxng">;
export interface SearchRequest {
    readonly query: string;
    readonly maxResults?: number;
    /** 显式指定后端时只尝试它；缺省表示按路由顺序尝试全部候选。 */
    readonly provider?: ProviderId | "auto";
}
export interface SearchSource {
    readonly url: string;
    readonly title?: string;
    readonly snippet?: string;
    readonly publishedAt?: string;
}
export interface SearchResult {
    readonly content?: string;
    readonly sources: readonly SearchSource[];
    readonly truncated: boolean;
    readonly backend: ProviderId;
    readonly accessTier: "anonymous" | "billable";
}
/** 只允许非秘密配置；计费授权来自宿主可信配置，而不是搜索请求。 */
export interface SearchOptions {
    readonly allowBillable?: boolean;
    readonly timeoutMs?: number;
    readonly totalTimeoutMs?: number;
    readonly maxResponseBytes?: number;
    readonly maxChars?: number;
    readonly retries?: number;
    readonly cooldownOverrideMs?: number;
    readonly stateDirectory?: string;
    /** 成功结果的内存缓存时长（毫秒，0 关闭）；只影响同进程内的重复查询。 */
    readonly cacheTtlMs?: number;
    /** Exa 月度赠金额度（美元）；达到上限后跳过 Exa 密钥通道，0 表示不限。 */
    readonly exaMonthlyBudgetUsd?: number;
    /** Exa 每日计费上限（美元）；防止一次长冷却把整月赠金在一天内用光，0 表示不限。 */
    readonly exaDailyBudgetUsd?: number;
    /**
     * 账本余额为 0 时是否连其他计费后端一并停用。
     *
     * 默认 false：每个计费后端按自己的额度决定是否参与——Exa 没钱就不进候选，
     * 有余额的其他后端照常可用；有余额时，计费通道会在匿名通道冷却或失败时接管。
     * 置 true 则退化为「账本一空，整条计费链停用」。
     */
    readonly billableRequiresBudget?: boolean;
    /**
     * 是否让上一次的匿名赢家在短时间内优先（默认 true）。
     *
     * 借鉴 OpenCode 的 provider affinity：偶尔换了后端之后就稳定用它，
     * 避免每次搜索在不同通道之间抖动。关掉则始终按静态顺序。
     */
    readonly providerAffinity?: boolean;
    /**
     * 匿名阶段的最大在途请求数（含对冲出来的副本）；1 表示严格串行。
     *
     * 只有在 {@link anonymousHedge} 打开或通道失败补位时才会超过 1；
     * 计费阶段永远串行，且必须等匿名阶段彻底失败后才开始。
     */
    readonly anonymousConcurrency?: number;
    /**
     * 是否启用对冲式并发（默认 true）。
     *
     * 先起跑一条通道；若它在「对冲延迟」内没有返回，再复制一条到下一个候选，
     * 先到者胜出并取消其余。失败会立即补位，因此快速失败仍是逐个尝试。
     */
    readonly anonymousHedge?: boolean;
    /** 固定对冲延迟（毫秒）；未设置时使用该后端近期成功延迟的 p95。 */
    readonly anonymousHedgeDelayMs?: number;
    /** 自建 SearXNG 的根地址；未配置时该提供方不参与路由。 */
    readonly searxngBaseUrl?: string;
}
/** 注入点只用于离线测试与宿主适配；生产取钥只在授权分支中执行。 */
export interface SearchDependencies {
    readonly fetch?: typeof globalThis.fetch;
    readonly env?: Readonly<Record<string, string | undefined>>;
    readonly resolveKey?: (provider: KeyProviderId, signal: AbortSignal) => string | undefined | Promise<string | undefined>;
    /** 计费授权的实时来源；宿主把它接到可热更新的配置字段，缺省则沿用构造参数。 */
    readonly allowBillableLive?: () => boolean;
    /** 授权后需要解析的计费后端；缺省为内核登记的全部计费后端。 */
    readonly keyProviders?: readonly KeyProviderId[];
    /** 是否允许密钥包含空格等空白可打印字符（Pi 兼容旧行为）。 */
    readonly allowWhitespaceKeys?: boolean;
    /** 是否把底层异常文本（脱敏后）带进失败诊断；默认不带。 */
    readonly includeErrorDetail?: boolean;
    readonly clock?: () => number;
    /**
     * 通道计时回调：每次尝试的开始与结束各触发一次。
     *
     * 宿主用它把「哪个通道、什么时刻、花了多久、结果如何」写进自己的诊断日志；
     * 不设置时内核不做任何额外工作。
     */
    readonly onTiming?: (event: SearchTimingEvent) => void;
}
/** 一次通道尝试的计时快照；不含查询、密钥或响应内容。 */
export interface SearchTimingEvent {
    readonly backend: string;
    readonly channel: "free" | "key";
    readonly phase: "start" | "ok" | "error";
    /** 相对本次搜索开始的毫秒数。 */
    readonly atMs: number;
    /** 该次尝试已用毫秒数；start 阶段为 0。 */
    readonly elapsedMs: number;
    /** 失败时的分类（成功与 start 阶段不填）。 */
    readonly kind?: string;
    /**
     * 所属搜索的单调标识（同一引擎内递增）。
     *
     * 并发调用时日志会交错，没有这个标识就无法把同一次搜索的多行归到一起。
     * 用计数器而不是时间戳：同一毫秒内并发启动的两次搜索会撞号。
     */
    readonly runId: number;
    /** 该次搜索开始时的毫秒时间戳，便于与外部时钟对齐。 */
    readonly runStartedAtMs: number;
}
export interface SearchEngine {
    search(request: SearchRequest, signal?: AbortSignal): Promise<SearchResult>;
    /** 停止接受新调用，撤销所有在途请求，收尾自身客户端与状态写入。 */
    dispose(): Promise<void>;
}
