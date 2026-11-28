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
    anonymousConcurrency?: number;
    anonymousHedge?: boolean;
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
/**
 * 解析单个后端的密钥：环境变量优先，其次 DSH 凭据域。
 *
 * 插件页写入的 Exa key 落在 DSH 凭据库里，这里读出来交给搜索内核；
 * 任何读取失败都降级为 undefined，匿名通道与显式诊断不被凭据库问题阻断。
 */
export declare function resolveHostKey(ctx: unknown, provider: ProviderId, env?: Readonly<Record<string, string | undefined>>, signal?: AbortSignal): Promise<string | undefined>;
/** 遵循官方 DSH_HOME 的路径规则，但不读取任何宿主配置或凭据文件。 */
export declare function defaultStateDirectory(env?: Readonly<Record<string, string | undefined>>): string;
/** 搜索提供方：把内核结果收敛为 DSH 的 `WebSearchResult`。 */
export declare class FreeFirstProvider implements WebSearchProvider {
    private readonly engine;
    private readonly maxChars;
    readonly id = "free-first";
    private disposed;
    constructor(engine: SearchEngine, maxChars: number);
    available(): boolean;
    search(request: WebSearchRequest, signal?: AbortSignal): Promise<WebSearchResult>;
    dispose(): Promise<void>;
}
/** 抓取提供方：非 2xx 是结果而不是异常，符合 DSH 对抓取层的约定。 */
export declare class LocalFirstFetchProvider implements WebFetchProvider {
    private readonly config;
    /** 传输层依赖：生产用默认实现，测试可注入离线替身。 */
    private readonly dependencies;
    readonly id = "local-first";
    private disposed;
    /** 在途抓取的取消控制器：卸载时必须一并撤销，否则旧请求仍会返回正文。 */
    private readonly active;
    constructor(config: ReturnType<typeof readWebFetchConfig>, 
    /** 传输层依赖：生产用默认实现，测试可注入离线替身。 */
    dependencies?: FetchDependencies);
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
