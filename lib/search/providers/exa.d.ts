/** Exa REST 请求与响应适配；仅密钥通道使用，匿名通道仍由官方 MCP 承担。 */
import { type SearchErrorKind, type WebSource } from "../core.js";
import { type ApiChannel, type RequestSpec } from "../protocol.js";
/** 交互式搜索的默认档位：lite 单价 $4/1k，约为 auto（$7/1k）的六成。 */
export declare const EXA_SEARCH_TYPE = "lite";
/**
 * 构造 Exa 密钥通道请求。
 *
 * 密钥只放请求头（`x-api-key`）：URL 会进入代理、监控与 Referer，
 * 不应承载任何凭据。lite 只接受有限参数，这里只发送它明确支持的字段。
 */
export declare function buildExaRequest(query: string, maxResults: number, key: string | undefined, channel: ApiChannel): RequestSpec;
/** 解析 Exa 原生结果：highlights 拼成摘要，缺失时退回 text。 */
export declare function parseExaResponse(body: string, maxResults: number): WebSource[];
/** Exa 的 HTTP 错误分类：402 表示赠金/额度耗尽，429 是限流。 */
export declare function exaHttpKind(status: number, detail: string): SearchErrorKind;
