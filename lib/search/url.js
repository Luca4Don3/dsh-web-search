/**
 * 搜索结果 URL 的规范化去重键。
 *
 * 只用于判断两条来源是否指向同一资源，不改变展示给模型的原始 URL。
 * 搜索 API 经常给同一页面挂 utm_*、fbclid 等跟踪参数，或换成 www、
 * 加片段/默认端口；这些差异不应让同一结果占两个位置。参考 A3Boy/
 * dsh-web-tools 的窄名单做法：只剥离无业务含义的跟踪参数，不确认语义的
 * 查询参数（如 page、source、lang）一律保留，避免合并真正不同的页面。
 */
/** 明确只用于点击跟踪或遥测的查询参数；不扩展为泛化的“所有未知参数”。 */
const TRACKING_PARAMS = new Set([
    "fbclid", "gclid", "dclid", "msclkid", "yclid", "twclid", "igshid",
    "mc_cid", "mc_eid", "_hsenc", "_hsmi", "mkt_tok", "vero_id",
    "oly_anon_id", "oly_enc_id", "spm", "scm", "ref_src", "ref_url",
]);
/**
 * 生成稳定的来源去重键。
 *
 * 规则：去掉片段与跟踪参数；主机名转小写并去掉一个前导 www.；
 * 默认端口由 URL 构造器处理；保留协议、路径、非跟踪查询参数及其顺序。
 * 无法解析的输入退化为去空白后的原字符串，保持既有“按原始 URL 去重”行为。
 *
 * @param rawUrl - 搜索结果提供的 URL。
 * @returns 用于比较的去重键；不是展示用 URL。
 */
export function canonicalSourceKey(rawUrl) {
    const trimmed = rawUrl.trim();
    try {
        const url = new URL(trimmed);
        url.hash = "";
        url.hostname = url.hostname.toLowerCase().replace(/^www\./u, "");
        for (const key of [...url.searchParams.keys()]) {
            const lower = key.toLowerCase();
            if (lower.startsWith("utm_") || TRACKING_PARAMS.has(lower))
                url.searchParams.delete(key);
        }
        return url.toString();
    }
    catch {
        return trimmed;
    }
}
