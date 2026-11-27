/** SearXNG REST 请求与响应适配；只支持自建实例，不读取任何密钥。 */
import { BackendError } from "../core.js";
import { collectSources, normalizeSource, parseResponseObject } from "../protocol.js";
/** 归一化实例根地址：去掉尾部斜杠并校验协议。 */
export function normalizeSearxngBase(baseUrl) {
    const trimmed = baseUrl.trim().replace(/\/+$/u, "");
    let url;
    try {
        url = new URL(trimmed);
    }
    catch {
        throw new BackendError("searxng 地址无效", "protocol_error");
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new BackendError("searxng 地址必须是 http(s)", "protocol_error");
    }
    return trimmed;
}
/**
 * 构造 SearXNG 搜索请求。
 *
 * 只请求 JSON 格式；实例需要允许 `format=json`（公开实例通常默认关闭）。
 */
export function buildSearxngRequest(baseUrl, query, maxResults) {
    const root = normalizeSearxngBase(baseUrl);
    const target = new URL(`${root}/search`);
    target.searchParams.set("q", query);
    target.searchParams.set("format", "json");
    target.searchParams.set("language", "zh-CN");
    target.searchParams.set("safesearch", "0");
    void maxResults;
    return {
        url: target.toString(),
        method: "GET",
        headers: { accept: "application/json" },
    };
}
/** 解析 SearXNG 的 results 数组；字段与通用来源结构一一对应。 */
export function parseSearxngResponse(body, maxResults) {
    const record = parseResponseObject("searxng", body);
    if (!Array.isArray(record.results))
        throw new BackendError("searxng 响应缺少 results 数组", "protocol_error");
    return collectSources("searxng", record.results, maxResults, (item) => {
        if (item === null || typeof item !== "object" || Array.isArray(item))
            return undefined;
        const result = item;
        return normalizeSource({
            url: result.url,
            title: result.title,
            snippet: result.content,
            publishedAt: result.publishedDate,
        });
    });
}
