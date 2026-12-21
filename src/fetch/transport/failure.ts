/**
 * 传输层失败分类。
 *
 * Node 与 undici 把网络故障的类别藏在错误码里；直接向模型报告“网络错误”会丢掉
 * DNS、证书、连接重置等可操作信息。这里按官方 dsh-web-fetch-http 的公开错误码
 * 做保守映射：只有明确的系统错误码才细分，未知、混合或跨类别的错误仍归为
 * network_error。分类只改变错误码与消息，不改变重试、超时或安全策略。
 */

import type { FetchErrorKind } from "../errors.js";

/** 一类传输失败：稳定的抓取错误分类、模型可读摘要与覆盖的系统错误码。 */
interface FailureClass {
	readonly kind: FetchErrorKind;
	readonly summary: string;
	readonly codes: readonly string[];
}

const DNS_FAILED: FailureClass = {
	kind: "dns_failed",
	summary: "DNS 解析失败",
	codes: ["ENOTFOUND", "EAI_AGAIN", "EAI_FAIL", "EAI_NONAME", "EAI_NODATA"],
};

const CONNECTION_REFUSED: FailureClass = {
	kind: "connection_refused",
	summary: "连接被拒绝",
	codes: ["ECONNREFUSED"],
};

const CONNECTION_TIMEOUT: FailureClass = {
	kind: "connection_timeout",
	summary: "连接超时",
	codes: ["ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT"],
};

const CERTIFICATE_INVALID: FailureClass = {
	kind: "certificate_invalid",
	summary: "证书校验失败",
	codes: [
		"CERT_HAS_EXPIRED", "CERT_NOT_YET_VALID", "CERT_REVOKED", "CERT_UNTRUSTED", "CERT_REJECTED",
		"CERT_SIGNATURE_FAILURE", "DEPTH_ZERO_SELF_SIGNED_CERT", "SELF_SIGNED_CERT_IN_CHAIN",
		"UNABLE_TO_GET_ISSUER_CERT", "UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
		"UNABLE_TO_DECRYPT_CERT_SIGNATURE", "CERT_CHAIN_TOO_LONG", "INVALID_CA", "HOSTNAME_MISMATCH",
		"ERR_TLS_CERT_ALTNAME_INVALID",
	],
};

const CONNECTION_INTERRUPTED: FailureClass = {
	kind: "connection_interrupted",
	summary: "连接中断",
	codes: ["ECONNRESET", "ECONNABORTED", "EPIPE", "ERR_STREAM_PREMATURE_CLOSE", "UND_ERR_SOCKET"],
};

const NETWORK_UNREACHABLE: FailureClass = {
	kind: "network_unreachable",
	summary: "网络或主机不可达",
	codes: ["ENETUNREACH", "EHOSTUNREACH", "ENETDOWN", "EHOSTDOWN"],
};

const CLASSES: readonly FailureClass[] = [
	DNS_FAILED,
	CONNECTION_REFUSED,
	CONNECTION_TIMEOUT,
	CERTIFICATE_INVALID,
	CONNECTION_INTERRUPTED,
	NETWORK_UNREACHABLE,
];

const UNCLASSIFIED: FailureClass = { kind: "network_error", summary: "网络请求失败", codes: [] };

/** cause 链最多向下追四层，防止循环或过深的包装掩盖真实错误。 */
const MAX_CAUSE_HOPS = 4;

/** AggregateError 的明细最多列出四次尝试，其余只计数。 */
const MAX_ATTEMPTS = 4;

/** 模型可见技术明细的字符上限；摘要部分不裁剪。 */
const MAX_DETAIL_CHARS = 500;

/** 一次传输失败的分类结果。 */
export interface TransportFailure {
	readonly kind: FetchErrorKind;
	readonly message: string;
}

/** 沿 cause 链找到最内层错误。 */
function innermostCause(error: unknown): unknown {
	let current = error;
	for (let hop = 0; hop < MAX_CAUSE_HOPS; hop++) {
		if (typeof current !== "object" || current === null) break;
		const cause = (current as { readonly cause?: unknown }).cause;
		if (cause === undefined || cause === current) break;
		current = cause;
	}
	return current;
}

/** 取系统错误码；非字符串或缺省的 code 不参与分类。 */
function systemCodeOf(error: unknown): string | undefined {
	if (typeof error !== "object" || error === null) return undefined;
	const code = (error as { readonly code?: unknown }).code;
	return typeof code === "string" && code.length > 0 ? code : undefined;
}

/** 错误自身的文本，压缩空白后返回；空消息回退到整个失败对象的文本。 */
function messageOf(error: unknown, fallback: unknown): string {
	const text = (value: unknown): string => (value instanceof Error ? value.message : String(value)).replace(/\s+/gu, " ").trim();
	const own = text(error);
	return own.length > 0 ? own : text(fallback);
}

/** 把明细裁到字符上限，保留省略号表示截断。 */
function bounded(detail: string): string {
	const normalized = detail.length > 0 ? detail : "未知错误";
	return normalized.length > MAX_DETAIL_CHARS ? normalized.slice(0, MAX_DETAIL_CHARS - 1) + "…" : normalized;
}

/** 列出 AggregateError 的前几次尝试，其余只给数量。 */
function attemptsDetail(attempts: readonly unknown[], fallback: unknown): string {
	const named = attempts.slice(0, MAX_ATTEMPTS).map((attempt) => messageOf(attempt, fallback));
	const rest = attempts.length - named.length;
	return named.join("; ") + (rest > 0 ? "; 另有 " + String(rest) + " 次尝试" : "");
}

/**
 * 把一次传输拒绝归入固定分类。
 *
 * 双栈连接时，操作系统可能把多个尝试包成 AggregateError；若其中一类是
 * “不可达”而另一类更具体，则以更具体的一类为准。多个互不兼容的类别
 * 或无法识别的错误回退为 network_error。
 *
 * @param error - 请求或正文读取抛出的错误。
 * @returns 稳定的分类与包含系统错误码的有界消息。
 */
export function classifyTransportFailure(error: unknown): TransportFailure {
	const innermost = innermostCause(error);
	const aggregate = innermost instanceof AggregateError && innermost.errors.length > 0;
	const attempts = aggregate ? innermost.errors.map(innermostCause) : [innermost];
	const codes = attempts.map(systemCodeOf);
	const matched = codes
		.map((code) => CLASSES.find((candidate) => code !== undefined && candidate.codes.includes(code)))
		.filter((candidate): candidate is FailureClass => candidate !== undefined);
	const unique = [...new Set(matched)];
	const narrowed = unique.length === 2 ? unique.filter((candidate) => candidate !== NETWORK_UNREACHABLE) : unique;
	const chosen = narrowed.length === 1 && narrowed[0] !== undefined ? narrowed[0] : UNCLASSIFIED;
	const distinctCodes = [...new Set(codes.filter((code): code is string => code !== undefined))];
	const systemCode = distinctCodes.length === 1 ? distinctCodes[0] : undefined;
	const detail = bounded(aggregate ? attemptsDetail(attempts, error) : messageOf(innermost, error));
	const suffix = systemCode === undefined ? "" : " (" + systemCode + ")";
	return { kind: chosen.kind, message: chosen.summary + suffix + "：" + detail };
}
