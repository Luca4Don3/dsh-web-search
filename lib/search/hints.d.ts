/**
 * SearchHints：从查询里提取确定性的站点约束。
 *
 * 当前只吸收 A3Boy/dsh-web-tools 中“显式约束变硬过滤”的最小切片：
 * `site:example.com` 表示只接受该域名及其子域，`-site:example.com` 表示排除；
 * 其它语义（时间、主题、排序、语言）和 provider 原生参数映射留给后续 PR。
 * 查询词本身不在这里改写，避免上游本来支持 site: 时反而降低召回。
 */
/** 一个查询可用的站点约束；没有约束时 hasDomainFilter 为 false。 */
export interface SearchHints {
    readonly includeDomains: readonly string[];
    readonly excludeDomains: readonly string[];
    readonly hasDomainFilter: boolean;
}
/**
 * 解析查询中的站点约束。
 *
 * 与浏览器搜索运算符一致：`site:` 是包含域（含子域），`-site:` 是排除域；
 * 同一个域同时出现时排除优先。
 *
 * @param query - 原始查询。
 * @returns 规范化后的包含/排除域名与是否存在约束。
 */
export declare function parseSearchHints(query: string): SearchHints;
/** 判断一个来源是否满足站点约束；没有约束时恒为 true。 */
export declare function sourceMatchesHints(rawUrl: string, hints: SearchHints): boolean;
