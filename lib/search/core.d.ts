/** 搜索后端共用的结果类型、错误分类与响应校验；不访问网络或凭据。 */
import type { SearchSource } from "./contracts.js";
/** 兼容旧名称：来源结构与内核契约一致。 */
export type WebSource = SearchSource;
export type SearchErrorKind = "quota_preflight" | "quota_exhausted" | "rate_limited" | "invalid_key" | "server_error" | "network_error" | "timeout" | "aborted" | "protocol_error" | "response_too_large" | "budget_exhausted"
/**
 * 上游正常应答，但结果集为空。
 *
 * 这不等于「通道坏了」：官方 Search API 明确把空结果数组视为成功。
 * 单独分类才能把「真的没搜到」与「所有通道都失败」区分开。
 */
 | "empty_result";
/** 带分类的错误；请求层回填实际尝试次数。 */
export declare class BackendError extends Error {
    readonly kind: SearchErrorKind;
    readonly retryAfterMs?: number | undefined;
    attempts: number;
    /**
     * 该通道应当冷却多久（毫秒）。
     *
     * 用于「重试也不会好」的情形：例如匿名通道被上游按策略永久拒绝（IP 被判定为
     * VPN/代理）。这类失败按普通阶梯退避会在几小时后又白试一轮，所以由错误本身
     * 给出更长的冷却时长，优先级高于配置的 cooldownOverrideMs。
     */
    cooldownHintMs?: number;
    constructor(message: string, kind: SearchErrorKind, retryAfterMs?: number | undefined);
    get retryable(): boolean;
}
export declare function statusKind(status: number): SearchErrorKind;
export declare function messageKind(message: string): SearchErrorKind | undefined;
export declare function httpKind(status: number, detail: string): SearchErrorKind;
/**
 * 只接受不含内嵌凭据的可点击网页链接。
 *
 * 脚本、本地文件与内联数据不是可引用的来源；带内嵌凭据的地址
 * （用户信息段不是空的那种）也不行，那会把凭据带进搜索结果。
 */
export declare function isHttpUrl(value: string): boolean;
/** 单条诊断文本的上限：足够定位问题，又不会把会话或错误结果撑大。 */
export declare const MAX_DIAGNOSTIC_CHARS = 300;
/** 多条失败汇总的上限。 */
export declare const MAX_FAILURE_SUMMARY_CHARS = 1024;
/**
 * 裁剪诊断文本。
 *
 * 只负责长度，不做脱敏：调用方必须**先**完整脱敏再调用这里。
 * 反过来先截断会让密钥在中间被切断，留下无法再被匹配的凭据片段。
 */
export declare function clipDiagnostic(text: string, max?: number): string;
/** 提取各服务的错误文本；调用方必须在输出前脱敏。 */
export declare function errorDetailFrom(payload: unknown): string | undefined;
