/** Exa REST 请求与响应适配；仅密钥通道使用，匿名通道仍由官方 MCP 承担。 */
import { BackendError, httpKind } from "../core.js";
import { collectSources, normalizeSource, parseResponseObject, requireKey, } from "../protocol.js";
/** 交互式搜索的默认档位：lite 单价 $4/1k，约为 auto（$7/1k）的六成。 */
export const EXA_SEARCH_TYPE = "lite";
/**
 * 构造 Exa 密钥通道请求。
 *
 * 密钥只放请求头（`x-api-key`）：URL 会进入代理、监控与 Referer，
 * 不应承载任何凭据。lite 只接受有限参数，这里只发送它明确支持的字段。
 */
export function buildExaRequest(query, maxResults, key, channel) {
    const apiKey = requireKey("exa", key, channel);
    return {
        url: "https://api.exa.ai/search",
        method: "POST",
        headers: {
            accept: "application/json",
            "content-type": "application/json",
            "x-api-key": apiKey,
        },
        body: JSON.stringify({
            query,
            type: EXA_SEARCH_TYPE,
            numResults: maxResults,
            contents: { highlights: true },
        }),
    };
}
/** 解析 Exa 原生结果：highlights 拼成摘要，缺失时退回 text。 */
export function parseExaResponse(body, maxResults) {
    const record = parseResponseObject("exa", body);
    if (!Array.isArray(record.results))
        throw new BackendError("exa 响应缺少 results 数组", "protocol_error");
    return collectSources("exa", record.results, maxResults, (item) => {
        if (item === null || typeof item !== "object" || Array.isArray(item))
            return undefined;
        const result = item;
        const highlights = Array.isArray(result.highlights)
            ? result.highlights.filter((value) => typeof value === "string" && value.trim().length > 0)
            : [];
        const snippet = highlights.length > 0
            ? highlights.join("\n\n")
            : typeof result.text === "string" ? result.text : undefined;
        return normalizeSource({
            url: result.url,
            title: result.title,
            snippet,
            publishedAt: result.publishedDate,
        });
    });
}
/** Exa 的 HTTP 错误分类：402 表示赠金/额度耗尽，429 是限流。 */
export function exaHttpKind(status, detail) {
    if (status === 402)
        return "quota_exhausted";
    if (status === 429)
        return "rate_limited";
    return httpKind(status, detail);
}
