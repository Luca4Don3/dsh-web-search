/** SearXNG REST 请求与响应适配；只支持自建实例，不读取任何密钥。 */
import { type WebSource } from "../core.js";
import { type RequestSpec } from "../protocol.js";
/** 归一化实例根地址：去掉尾部斜杠并校验协议。 */
export declare function normalizeSearxngBase(baseUrl: string): string;
/**
 * 构造 SearXNG 搜索请求。
 *
 * 只请求 JSON 格式；实例需要允许 `format=json`（公开实例通常默认关闭）。
 */
export declare function buildSearxngRequest(baseUrl: string, query: string, maxResults: number): RequestSpec;
/** 解析 SearXNG 的 results 数组；字段与通用来源结构一一对应。 */
export declare function parseSearxngResponse(body: string, maxResults: number): WebSource[];
