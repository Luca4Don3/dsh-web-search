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

const LABEL = "[a-z0-9](?:[a-z0-9-]*[a-z0-9])?";
const DOMAIN = "(?:" + LABEL + "\\.)+" + LABEL;
const SITE_INCLUDE = new RegExp("(?:^|\\s)site:(" + DOMAIN + ")(?=\\s|$)", "giu");
const SITE_EXCLUDE = new RegExp("(?:^|\\s)-site:(" + DOMAIN + ")(?=\\s|$)", "giu");

/** 统一大小写、去掉前导 www 与末尾点，便于按域名边界比较。 */
function normalizeDomain(value: string): string {
	return value.toLowerCase().replace(/^www\./u, "").replace(/\.$/u, "");
}

function collect(regex: RegExp, query: string): string[] {
	regex.lastIndex = 0;
	const found: string[] = [];
	for (const match of query.matchAll(regex)) {
		const domain = normalizeDomain(match[1] ?? "");
		if (domain.length > 0 && !found.includes(domain)) found.push(domain);
	}
	return found;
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
export function parseSearchHints(query: string): SearchHints {
	const include = collect(SITE_INCLUDE, query);
	const exclude = collect(SITE_EXCLUDE, query);
	const excluded = new Set(exclude);
	return {
		includeDomains: include.filter((domain) => !excluded.has(domain)),
		excludeDomains: exclude,
		hasDomainFilter: include.length > 0 || exclude.length > 0,
	};
}

/** 判断一个来源是否满足站点约束；没有约束时恒为 true。 */
export function sourceMatchesHints(rawUrl: string, hints: SearchHints): boolean {
	if (!hints.hasDomainFilter) return true;
	let host: string;
	try {
		host = normalizeDomain(new URL(rawUrl).hostname);
	} catch {
		return false;
	}
	const matches = (domain: string): boolean => host === domain || host.endsWith("." + domain);
	if (hints.excludeDomains.some(matches)) return false;
	if (hints.includeDomains.length === 0) return true;
	return hints.includeDomains.some(matches);
}
