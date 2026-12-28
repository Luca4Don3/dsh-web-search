/**
 * Pi 宿主适配层：把 `web_fetch` 注册为模型工具。
 *
 * 执行逻辑全部委托给宿主无关内核 {@link fetchPage}：目标校验、逐跳重定向、
 * 绝对截止时间、字符集解码与正文提取都只有一份实现。这里只保留
 * Pi 特有的部分——参数 schema、错误到 Pi 工具错误的映射、以及 details 形态。
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { DEFAULT_MAX_CHARS, MAX_CHARS_LIMIT, readWebFetchConfig, type WebFetchConfig } from "../fetch/config.js";
import { FetchError, type FetchErrorKind } from "../fetch/errors.js";
import { FETCH_MODES, type FetchDetails, type FetchMode } from "../fetch/params.js";
import { extractContent } from "../fetch/extract/index.js";
import { resolveFetchTarget } from "../fetch/transport/url-policy.js";
import { httpFetch } from "../fetch/transport/http-client.js";
import { fetchPage, type FetchDependencies } from "../fetch/index.js";

/** web_fetch 工具的模型可见参数表。 */
export const WebFetchParams = Type.Object({
	url: Type.String({
		description:
			"The absolute http(s) URL to read. Only public addresses are reachable; private, loopback and cloud metadata addresses are refused.",
	}),
	mode: Type.Optional(
		Type.Union(FETCH_MODES.map((mode) => Type.Literal(mode)), {
			description:
				"How to extract the body: auto may fall back to whole-page text when the main container looks too short; article keeps only the main container; text strips all markup. Defaults to auto.",
		}),
	),
	maxChars: Type.Optional(
		Type.Integer({
			description: `Maximum characters of body text returned to the model. Defaults to ${DEFAULT_MAX_CHARS}.`,
			minimum: 1,
			maximum: MAX_CHARS_LIMIT,
		}),
	),
});

/** `web_fetch` 的结构化输出 Schema（Pi 1.9+ Codemode 与 `pi.getAllTools()` 契约）。 */
export const WebFetchOutputSchema = Type.Object({
	requestedUrl: Type.String(),
	finalUrl: Type.String(),
	contentType: Type.String(),
	statusCode: Type.Integer(),
	redirectCount: Type.Integer({ minimum: 0 }),
	title: Type.Optional(Type.String()),
	markdown: Type.String(),
	extractedChars: Type.Integer({ minimum: 0 }),
	truncated: Type.Boolean(),
});

export type WebFetchDetails = FetchDetails;
export type { WebFetchConfig, FetchErrorKind, FetchMode };

/** 抓取与提取的依赖；默认走真实实现，测试可整体注入。 */
export interface WebFetchDependencies extends FetchDependencies {}

/** 可注入配置与依赖；测试只替换需要替换的部分。 */
export interface WebFetchOptions extends WebFetchDependencies {
	config?: () => WebFetchConfig;
}

/** 把配置读取收敛为一次调用，便于测试注入。 */
function resolveConfig(override?: () => WebFetchConfig): WebFetchConfig {
	try {
		const config = (override ?? readWebFetchConfig)();
		// 远程回退尚未实现：明确失败，而不是静默忽略。
		if (config.remoteFallback !== "off") throw new FetchError("远程回退尚未实现，请将 PI_WEB_FETCH_REMOTE_FALLBACK 设为 off", "remote_blocked");
		return config;
	} catch (error) {
		if (error instanceof FetchError && error.kind === "remote_blocked") throw error;
		// 配置读取的错误文本只含变量名与规则，不含取值：保留它，用户才知道该改哪一个。
		const named = error instanceof Error && /^PI_WEB_FETCH_[A-Z0-9_]+/u.test(error.message);
		throw new FetchError(named ? (error as Error).message : "web_fetch 配置无效", "blocked_url", {});
	}
}

/** 注册 `web_fetch` 工具。 */
export default function piWebFetch(pi: ExtensionAPI, options: WebFetchOptions = {}): void {
	pi.registerTool({
		name: "web_fetch",
		label: "Web Fetch",
		description:
			"读取一个公开 URL 并返回适合模型阅读的正文。本地直接抓取优先，不执行网页脚本，不携带任何凭据；私有与内网地址一律拒绝。",
		promptSnippet: "Fetch a public http(s) URL directly without cookies or scripts and extract readable Markdown.",
		promptGuidelines: [
			"Use web_fetch only for public http(s) URLs; private, loopback, and cloud-metadata addresses are blocked.",
		],
		parameters: WebFetchParams,
		outputSchema: WebFetchOutputSchema,
		annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
		async execute(_toolCallId, params, signal) {
			const startedAt = Date.now();
			if (signal?.aborted) throw new FetchError("操作已取消", "aborted", {});
			const config = resolveConfig(options.config);
			const url = typeof params.url === "string" ? params.url.trim() : "";
			if (url.length === 0) throw new FetchError("url 不能为空", "invalid_url", {});
			const mode = params.mode ?? "auto";
			const maxChars = params.maxChars ?? config.maxChars;
			if (!Number.isSafeInteger(maxChars) || maxChars < 1 || maxChars > MAX_CHARS_LIMIT) {
				throw new FetchError("maxChars 超出允许范围", "invalid_url", {});
			}
			if (mode !== "auto" && mode !== "article" && mode !== "text") throw new FetchError("mode 不受支持", "invalid_url");
			// 全部执行逻辑由内核完成：本层不再自行编排截止时间、重定向与提取。
			const outcome = await fetchPage({ url, mode: mode as FetchMode, maxChars }, config, {
				...(options.resolveTarget === undefined ? {} : { resolveTarget: options.resolveTarget }),
				...(options.fetchPage === undefined ? {} : { fetchPage: options.fetchPage }),
				...(options.extract === undefined ? {} : { extract: options.extract }),
			}, signal);
			return {
				content: [{ type: "text", text: outcome.markdown }],
				structuredContent: {
					requestedUrl: outcome.requestedUrl,
					finalUrl: outcome.finalUrl,
					contentType: outcome.contentType,
					statusCode: outcome.statusCode,
					redirectCount: outcome.redirectCount,
					...(outcome.title === undefined ? {} : { title: outcome.title }),
					markdown: outcome.markdown,
					extractedChars: outcome.extractedChars,
					truncated: outcome.truncated,
				},
				details: {
					requestedUrl: outcome.requestedUrl,
					finalUrl: outcome.finalUrl,
					contentType: outcome.contentType,
					statusCode: outcome.statusCode,
					redirectCount: outcome.redirectCount,
					...(outcome.title === undefined ? {} : { title: outcome.title }),
					provider: "direct",
					extractedChars: outcome.extractedChars,
					truncated: outcome.truncated,
					durationMs: Date.now() - startedAt,
				} satisfies WebFetchDetails,
			};
		},
	});
}

export { extractContent, resolveFetchTarget, httpFetch };
