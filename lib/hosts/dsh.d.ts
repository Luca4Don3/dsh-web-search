/**
 * DSH 宿主适配层：把搜索与抓取内核注册为 `ctx.web` 的两个提供方。
 *
 * - 搜索提供方 id 固定为 `free-first`，保持既有安装与补丁配置不变。
 * - 抓取提供方 id 为 `local-first`：官方插件已占用 `http`，复用同一 id 会触发
 *   `WEB_DUPLICATE_PROVIDER`，因此这里使用独立 id，由补丁显式选择。
 * - 不创建模型工具、不替换官方网页抓取；两个提供方都可以单独关闭。
 */
import type { Context } from "@deepseek-ai/cordis";
import z from "@deepseek-ai/schemastery";
import { type WebFetchProvider, type WebFetchRequest, type WebFetchResult, type WebSearchProvider, type WebSearchRequest, type WebSearchResult } from "@deepseek-ai/dsh-web";
import type { AnnotatedSearchResult } from "../search/engine.js";
import { createSearchEngine, clampResults, renderOutcome, type SearchOutcomeResult } from "../search/engine.js";
import type { ProviderId } from "../search/contracts.js";
import type { SearchEngine } from "../search/contracts.js";
import { type FetchDependencies } from "../fetch/index.js";
import { readWebFetchConfig } from "../fetch/config.js";
import { type RateLimiter } from "../shared/rate-limit.js";
export declare const name = "web-search";
export declare const inject: string[];
export declare const PROVIDER_ID = "free-first";
export declare const FETCH_PROVIDER_ID = "local-first";
/** volatile 布尔既可能是裸布尔，也可能是带 get() 的可观察值。 */
type VolatileFlag = boolean | {
    get?: () => unknown;
} | undefined;
/** 读取 volatile 布尔：普通对象里的裸布尔与运行时的可观察值都接受。 */
export declare function readFlag(value: VolatileFlag): boolean;
/**
 * 没有秘密值、凭据源或可由模型覆盖的费用开关。
 *
 * 显式标注 z 的泛型：宿主依赖树里可能同时存在多份 schemastery，让 tsc
 * 推断会要求引用嵌套副本（TS2742），生成的声明文件因此不可移植。
 * volatile 字段让推断出的入参类型无法手工命名，这里用 any 保留可移植性。
 */
export declare const Config: z<any, any>;
export interface DshConfig {
    allowBillable?: VolatileFlag;
    exaDailyBudgetUsd?: number;
    billableRequiresBudget?: boolean;
    debugTiming?: VolatileFlag;
    rateLimitPerMinute?: number;
    rateLimitBurst?: number;
    anonymousConcurrency?: number;
    anonymousHedge?: boolean;
    providerAffinity?: boolean;
    anonymousHedgeDelayMs?: number;
    timeoutMs?: number;
    totalTimeoutMs?: number;
    maxResponseBytes?: number;
    maxChars?: number;
    retries?: number;
    cooldownOverrideMs?: number;
    stateDirectory?: string;
    cacheTtlMs?: number;
    exaMonthlyBudgetUsd?: number;
    searxngUrl?: string;
    fetchTimeoutMs?: number;
    fetchMaxResponseBytes?: number;
    fetchMaxChars?: number;
    fetchMaxRedirects?: number;
}
export declare function resolveHostKey(ctx: unknown, provider: ProviderId, env?: Readonly<Record<string, string | undefined>>, signal?: AbortSignal): Promise<string | undefined>;
/** 遵循官方 DSH_HOME 的路径规则，但不读取任何宿主配置或凭据文件。 */
export declare function defaultStateDirectory(env?: Readonly<Record<string, string | undefined>>): string;
/** 搜索提供方：把内核结果收敛为 DSH 的 `WebSearchResult`。 */
export declare class FreeFirstProvider implements WebSearchProvider {
    private readonly engine;
    /** 计费通道的使用记录出口；只写日志，不进入模型可见正文。 */
    private readonly onKeyedUse?;
    private readonly rateLimiter?;
    private readonly callerKey?;
    readonly id = "free-first";
    /**
     * 显示名与说明是宿主 0.2.2-rc.5 起新增的可选字段：支持的版本在提供方选择器里
     * 展示它们，老版本直接忽略、退回显示 id，因此不需要运行时版本判断。
     */
    readonly title = "\u533F\u540D\u4F18\u5148\u641C\u7D22";
    readonly description: {
        en: string;
        zh: string;
        ja: string;
        es: string;
        fr: string;
        de: string;
        ru: string;
        pt: string;
    };
    private disposed;
    constructor(engine: SearchEngine, 
    /** 计费通道的使用记录出口；只写日志，不进入模型可见正文。 */
    onKeyedUse?: ((result: AnnotatedSearchResult) => void) | undefined, rateLimiter?: RateLimiter | undefined, callerKey?: (() => string) | undefined);
    available(): boolean;
    search(request: WebSearchRequest, signal?: AbortSignal): Promise<WebSearchResult>;
    dispose(): Promise<void>;
}
/** 抓取提供方：非 2xx 是结果而不是异常，符合 DSH 对抓取层的约定。 */
export declare class LocalFirstFetchProvider implements WebFetchProvider {
    private readonly config;
    /** 传输层依赖：生产用默认实现，测试可注入离线替身。 */
    private readonly dependencies;
    private readonly rateLimiter?;
    private readonly callerKey?;
    readonly id = "local-first";
    /** 见 `FreeFirstProvider.title`：老版本宿主忽略这两个可选字段。 */
    readonly title = "\u672C\u5730\u76F4\u8FDE\u6293\u53D6";
    readonly description: {
        en: string;
        zh: string;
        ja: string;
        es: string;
        fr: string;
        de: string;
        ru: string;
        pt: string;
    };
    private disposed;
    /** 在途抓取的取消控制器：卸载时必须一并撤销，否则旧请求仍会返回正文。 */
    private readonly active;
    constructor(config: ReturnType<typeof readWebFetchConfig>, 
    /** 传输层依赖：生产用默认实现，测试可注入离线替身。 */
    dependencies?: FetchDependencies, rateLimiter?: RateLimiter | undefined, callerKey?: (() => string) | undefined);
    available(): boolean;
    fetch(request: WebFetchRequest, signal?: AbortSignal): Promise<WebFetchResult>;
    dispose(): void;
}
/** 测试用依赖注入不进入宿主配置，不调用真实凭据服务。 */
export declare function createPlugin(dependencies?: {
    fetch?: typeof globalThis.fetch;
    env?: Readonly<Record<string, string | undefined>>;
    resolveKey?: Parameters<typeof createSearchEngine>[1] extends infer D ? (D extends {
        resolveKey?: infer R;
    } ? R : never) : never;
    clock?: () => number;
}): {
    name: string;
    inject: string[];
    Config: z<any, any>;
    apply(ctx: Context, config?: DshConfig): void;
};
/** 默认导出遵循官方宿主插件的命名导出约定。 */
export declare function apply(ctx: Context, config?: DshConfig): void;
export type { SearchOutcomeResult, AnnotatedSearchResult };
export { clampResults, renderOutcome };
