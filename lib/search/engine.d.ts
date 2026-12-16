import { BackendError, type SearchErrorKind } from "./core.js";
import type { ProviderId, SearchDependencies, SearchEngine, SearchOptions, SearchRequest, SearchResult, SearchSource } from "./contracts.js";
export type { SearchTimingEvent } from "./contracts.js";
import { createQuotaManager } from "../quota/core.js";
/** 一次尝试：某个后端的某个通道。 */
export interface RouteStep {
    readonly backend: ProviderId;
    readonly channel: "free" | "key";
    /** key 通道使用的凭据；仅存在于内存，绝不写入日志、session 或落盘内容。 */
    readonly apiKey?: string;
}
/** 结构化的单次调用结果，供宿主渲染与诊断。 */
export interface SearchOutcomeResult {
    readonly backend: ProviderId;
    readonly channel: "free" | "key";
    readonly accessTier: "anonymous" | "billable";
    readonly text: string;
    readonly sources: readonly SearchSource[];
    readonly attempts: number;
    readonly failures: readonly SearchFailure[];
    readonly warnings: readonly string[];
    readonly quotaPersistence: "not_initialized" | "persistent" | "memory_only" | "degraded";
    readonly truncated: boolean;
    /** 所有通道都正常应答但没有结果：内容说明「没搜到」，来源为空。 */
    readonly emptyResult?: boolean;
}
/** 结构化失败记录；宿主可自行格式化，不强制使用同一种文案。 */
export interface SearchFailure {
    readonly label: string;
    readonly kind: SearchErrorKind | "unknown" | "cooldown" | "missing_key" | "budget_exhausted";
    readonly message: string;
    /** 上游给出的恢复时长；宿主据此区分 Retry-After 与固定退避。 */
    readonly retryAfterMs?: number;
}
/** 查询长度上限：宿主入口与内核共用一个数值，避免校验时机不一致。 */
export declare const MAX_QUERY_CHARS = 2000;
/**
 * 跨引擎实例共享的轻量运行时状态（结果缓存、近期延迟样本、匿名通道粘性）。
 *
 * 供每次调用动态读取配置并重建引擎的宿主（如 Pi）复用，避免缓存、
 * p95 自适应对冲与通道粘性在单次调用结束后被丢弃。
 */
export interface SearchRuntimeState {
    readonly resultCache: Map<string, {
        expiresAt: number;
        result: SearchOutcomeResult;
    }>;
    readonly latencySamples: Map<string, number[]>;
    stickyWinner: {
        backend: ProviderId;
        at: number;
    } | undefined;
}
/** 创建隔离的运行时状态；每个插件注册实例持有一份，测试互不串扰。 */
export declare function createSearchRuntimeState(): SearchRuntimeState;
export interface EngineOptions extends SearchOptions {
    /**
     * 复用调用方已有的额度管理器。
     *
     * 生产环境每次搜索新建实例即可；但宿主可能持有常驻管理器（例如 Pi 的
     * `/web-search-auth` 菜单要读取冷却状态），此时必须共用同一个实例，
     * 否则菜单看到的永远是一份空快照。
     */
    readonly quotaManager?: ReturnType<typeof createQuotaManager>;
    /** 跨调用复用的内存态（缓存、延迟样本与通道粘性）；不传时随引擎实例独立创建。 */
    readonly runtimeState?: SearchRuntimeState;
}
/** 对外错误只包含固定中文诊断与稳定代码，不保留上游异常或因果链。 */
export declare class SearchError extends Error {
    readonly code: string;
    /**
     * @param code 稳定的错误码，宿主按它路由。
     * @param detail 可选的诊断细节（已脱敏）。追加在固定文案之后，
     *   让调用方能看出具体是哪个服务商失败了，而不是只得到一句总述。
     */
    constructor(code: string, detail?: string);
}
/** 整次调用总预算耗尽；与单请求超时区分，出现后不再尝试任何后续通道。 */
export declare class BudgetExhaustedError extends BackendError {
    constructor(message?: string);
}
/** 只接受 1..20 的整数结果条数。 */
export declare function clampResults(value: number | undefined): number;
/** 渲染模型可见正文；两个宿主共用同一形态，避免行为漂移。 */
export declare function renderOutcome(query: string, outcome: {
    backend: ProviderId;
    text: string;
    sources: readonly SearchSource[];
}, maxChars: number, spillNote?: string): string;
declare function renderSources(sources: readonly SearchSource[], fallback: string): string;
export { renderSources };
export { readResponseTextLimited, DEFAULT_MAX_RESPONSE_BYTES, MAX_RESPONSE_BYTES } from "../shared/response-body.js";
export { parseMcpResponse } from "./mcp-protocol.js";
/** 脱敏统一走 `shared/redact`，Pi 与 DSH 使用同一份编码形态展开逻辑。 */
export { redactSecrets, expandSecrets } from "../shared/redact.js";
/** 构造独立搜索引擎；不读取宿主配置，只使用调用方给出的选项与依赖。 */
/** 正文落盘回调：返回写入路径与内容是否完整。 */
export type SpillWriter = (text: string) => Promise<{
    path: string;
    complete: boolean;
}>;
/** Exa 月度额度快照：只有金额与月份，不含任何密钥信息。 */
export interface ExaBudgetInfo {
    readonly month: string;
    readonly limitUsd: number;
    readonly spentUsd: number;
    readonly remainingUsd: number;
    readonly day: string;
    readonly dailyLimitUsd: number;
    readonly spentTodayUsd: number;
    readonly remainingTodayUsd: number;
}
/** 带通道标注的搜索结果：宿主据此提示「本次是否走了计费通道」。 */
export interface AnnotatedSearchResult extends SearchResult {
    readonly backend: ProviderId;
    readonly channel: "free" | "key";
    readonly accessTier: "anonymous" | "billable";
    readonly exaBudget?: ExaBudgetInfo;
}
/** 内核实例：在公开契约之外提供宿主诊断与呈现所需的附加能力。 */
export interface DetailedSearchEngine extends SearchEngine {
    searchDetailed(request: SearchRequest, signal?: AbortSignal): Promise<SearchOutcomeResult>;
    /** 与 {@link SearchEngine.search} 相同，但额外带回本次使用的通道与 Exa 额度快照。 */
    searchAnnotated(request: SearchRequest, signal?: AbortSignal): Promise<AnnotatedSearchResult>;
    /** Exa 月度额度快照；未启用状态目录时返回 undefined。 */
    exaBudgetInfo(): ExaBudgetInfo | undefined;
    /** 清除所有活动冷却，返回清除条数；用于人工解封误判的通道。 */
    clearCooldowns(): Promise<number>;
    searchWithSpill(request: SearchRequest, spill: SpillWriter, signal?: AbortSignal, cleanupSpill?: (path: string) => void): Promise<SearchOutcomeResult & {
        spillPath?: string;
        spillComplete?: boolean;
        spillFailed?: boolean;
    }>;
}
export declare function createSearchEngine(options?: EngineOptions, deps?: SearchDependencies): DetailedSearchEngine;
/** 兜底来源提取：并行 JSON → Exa 分块 → 逐行扫描。 */
export declare function extractSources(text: string, maxResults?: number): SearchSource[];
