/**
 * DSH 宿主适配层：把搜索与抓取内核注册为 `ctx.web` 的两个提供方。
 *
 * - 搜索提供方 id 固定为 `free-first`，保持既有安装与补丁配置不变。
 * - 抓取提供方 id 为 `local-first`：官方插件已占用 `http`，复用同一 id 会触发
 *   `WEB_DUPLICATE_PROVIDER`，因此这里使用独立 id，由补丁显式选择。
 * - 不创建模型工具、不替换官方网页抓取；两个提供方都可以单独关闭。
 */
import type { Context } from "@deepseek-ai/cordis";
import z from "@deepseek-ai/schemastery";

import {
	WebError,
	type WebFetchProvider,
	type WebFetchRequest,
	type WebFetchResult,
	type WebSearchProvider,
	type WebSearchRequest,
	type WebSearchResult,
} from "@deepseek-ai/dsh-web";
import { homedir } from "node:os";
import { appendFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import type { AnnotatedSearchResult, DetailedSearchEngine, SearchTimingEvent } from "../search/engine.js";
import { createSearchEngine, clampResults, renderOutcome, type SearchOutcomeResult } from "../search/engine.js";
import { getProviderMetadata } from "../search/registry.js";
import type { ProviderId } from "../search/contracts.js";
import type { SearchEngine } from "../search/contracts.js";
import { fetchPage, FetchError, safeDisplayUrl, type FetchDependencies } from "../fetch/index.js";
import {
	DEFAULT_MAX_CHARS as DEFAULT_FETCH_MAX_CHARS,
	DEFAULT_MAX_REDIRECTS as DEFAULT_FETCH_MAX_REDIRECTS,
	DEFAULT_TIMEOUT_MS as DEFAULT_FETCH_TIMEOUT_MS,
	readWebFetchConfig,
} from "../fetch/config.js";
import { DEFAULT_MAX_RESPONSE_BYTES, MAX_RESPONSE_BYTES } from "../shared/response-body.js";
import { createRateLimiter, type RateLimiter, type RateLimitDecision } from "../shared/rate-limit.js";
import { createGithubUpdateChecker } from "./github-update.js";

export const name = "web-search";
export const inject = ["web"];
export const PROVIDER_ID = "free-first";
export const FETCH_PROVIDER_ID = "local-first";

/** 已确认创建过日志目录的路径；每个进程只需成功一次。 */
const logDirectories = new Set<string>();

/** 首次写入前建目录：状态目录可能尚未创建，否则 append 失败会被静默吞掉。 */
function ensureLogDirectory(logPath: string): void {
	if (logDirectories.has(logPath)) return;
	try {
		mkdirSync(dirname(logPath), { recursive: true, mode: 0o700 });
		logDirectories.add(logPath);
	} catch {
		// 目录建不出来时仍尝试写入；失败不影响搜索。
	}
}

/** volatile 布尔既可能是裸布尔，也可能是带 get() 的可观察值。 */
type VolatileFlag = boolean | { get?: () => unknown } | undefined;

/** 读取 volatile 布尔：普通对象里的裸布尔与运行时的可观察值都接受。 */
export function readFlag(value: VolatileFlag): boolean {
	if (typeof value === "boolean") return value;
	return typeof value?.get === "function" && value.get() === true;
}

/**
 * 没有秘密值、凭据源或可由模型覆盖的费用开关。
 *
 * 显式标注 z 的泛型：宿主依赖树里可能同时存在多份 schemastery，让 tsc
 * 推断会要求引用嵌套副本（TS2742），生成的声明文件因此不可移植。
 * volatile 字段让推断出的入参类型无法手工命名，这里用 any 保留可移植性。
 */
export const Config: z<any, any> = z.object({
	// volatile：DSH 设置表单只投影 volatile 字段，插件页的「启用计费通道」写回的就是它。
	allowBillable: z.boolean().default(false).volatile(),
	timeoutMs: z.number().step(1).min(1).max(60_000).default(25_000),
	totalTimeoutMs: z.number().step(1).min(1_000).max(600_000).default(90_000),
	maxResponseBytes: z.number().step(1).min(1).max(MAX_RESPONSE_BYTES).default(DEFAULT_MAX_RESPONSE_BYTES),
	maxChars: z.number().step(1).min(1).max(200_000).default(24_000),
	retries: z.number().step(1).min(0).max(3).default(1),
	cooldownOverrideMs: z.number().step(1).min(0).max(86_400_000),
	stateDirectory: z.string(),
	/** 成功结果的内存缓存时长（毫秒，0 关闭）。 */
	cacheTtlMs: z.number().step(1).min(0).max(3_600_000).default(0),
	/** Exa 月度赠金额度（美元），0 表示不设上限。 */
	exaMonthlyBudgetUsd: z.number().min(0).max(10_000).default(10),
	/** Exa 每日计费上限（美元），0 表示不设上限；防止一次长冷却吃光整月赠金。 */
	exaDailyBudgetUsd: z.number().min(0).max(10_000).default(1),
	/** 账本余额为 0 时是否连其他计费后端一并停用（默认关闭：按各自额度过滤）。 */
	billableRequiresBudget: z.boolean().default(false),
	// volatile：插件页的「调试日志」开关直接写这个字段，无需改 YAML 或重启。
	debugTiming: z.boolean().default(false).volatile(),
	/** 每个调用方每分钟允许的搜索/抓取调用数；0 关闭。调用方取当前 DSH 会话，拿不到时全局共享。 */
	rateLimitPerMinute: z.number().step(1).min(0).max(6000).default(60),
	/** 令牌桶突发容量；默认 30。 */
	rateLimitBurst: z.number().step(1).min(1).max(1000).default(30),
	/** 匿名阶段的最大在途请求数（含对冲副本）；1 为严格串行。 */
	anonymousConcurrency: z.number().step(1).min(1).max(16).default(3),
	/** 是否启用对冲式并发：慢通道到点才复制一条，先返回者胜出。 */
	anonymousHedge: z.boolean().default(true),
	/** 是否让上一轮的匿名赢家短时间优先（减少通道抖动）。 */
	providerAffinity: z.boolean().default(true),
	/** 固定对冲延迟（毫秒）；留空则用该后端近期成功延迟的 p95。 */
	anonymousHedgeDelayMs: z.number().step(1).min(0).max(60_000),
	/** 自建 SearXNG 实例根地址；留空则不启用该提供方。 */
	searxngUrl: z.string(),
	/** 抓取侧的整次预算，与搜索预算相互独立。 */
	fetchTimeoutMs: z.number().step(1).min(1).max(60_000).default(20_000),
	fetchMaxResponseBytes: z.number().step(1).min(1).max(MAX_RESPONSE_BYTES).default(DEFAULT_MAX_RESPONSE_BYTES),
	fetchMaxChars: z.number().step(1).min(1).max(200_000).default(24_000),
	fetchMaxRedirects: z.number().step(1).min(1).max(5).default(3),
});

export interface DshConfig {
  allowBillable?: VolatileFlag;
  exaDailyBudgetUsd?: number;
  billableRequiresBudget?: boolean;
  debugTiming?: VolatileFlag;
  rateLimitPerMinute?: number;
  rateLimitBurst?: number;
  anonymousConcurrency?: number;
  anonymousHedge?: boolean;
  providerAffinity?: boolean;
  anonymousHedgeDelayMs?: number;
  timeoutMs?: number;
  totalTimeoutMs?: number;
  maxResponseBytes?: number;
  maxChars?: number;
  retries?: number;
  cooldownOverrideMs?: number;
  stateDirectory?: string;
  cacheTtlMs?: number;
  exaMonthlyBudgetUsd?: number;
  searxngUrl?: string;
  fetchTimeoutMs?: number;
  fetchMaxResponseBytes?: number;
  fetchMaxChars?: number;
  fetchMaxRedirects?: number;
}

/** DSH 凭据域（dsh-credentials）的可选接缝；不存在时保持环境变量语义。 */
interface CredentialSeam {
	resolve?: (ref: string) => Promise<{ value?: unknown } | undefined>;
}

/**
 * 解析单个后端的密钥：环境变量优先，其次 DSH 凭据域。
 *
 * 插件页写入的 Exa key 落在 DSH 凭据库里，这里读出来交给搜索内核；
 * 任何读取失败都降级为 undefined，匿名通道与显式诊断不被凭据库问题阻断。
 */
/**
 * 把一次通道尝试写成一行宿主日志。
 *
 * 目的是回答「为什么这次搜索这么慢」：哪条通道、什么时候起跑、跑了多久、结果如何。
 * 日志里不含查询、密钥或响应内容。
 *
 * @param ctx - 宿主上下文，用于取 logger。
 * @param event - 内核给出的计时快照。
 */
function logTiming(ctx: { readonly logger?: { info?: (message: string) => void } | undefined }, event: SearchTimingEvent, logPath: string): void {
	const at = `+${String(event.atMs).padStart(6)}ms`;
	const elapsed = `${String(event.elapsedMs).padStart(6)}ms`;
	const state = event.phase === "ok" ? "ok" : event.phase === "error" ? `error:${event.kind ?? "unknown"}` : "start";
	const line = `[dsh-web-search] run=${event.runId} ${at} ${event.backend}/${event.channel} ${state} elapsed=${elapsed}`;
	try {
		ctx.logger?.info?.(line);
	} catch {
		// 诊断失败不影响搜索。
	}
	// 宿主 logger 在桌面端未必落到可读文件，所以同时追加到状态目录，
	// 用户和排查者都能直接看。超过上限时只保留后半段。
	ensureLogDirectory(logPath);
	try {
		appendFileSync(logPath, line + "\n", { mode: 0o600 });
		const { size } = statSync(logPath);
		if (size > 256 * 1024) {
			const kept = readFileSync(logPath, "utf8").split("\n").slice(-400).join("\n");
			writeFileSync(logPath, kept, { mode: 0o600 });
		}
	} catch {
		// 写盘失败同样不影响搜索。
	}
}

/**
 * 取凭据服务，兼容「未在 inject 里声明」的读取限制。
 *
 * @param ctx - 宿主上下文。
 * @returns 凭据服务，或宿主没有该服务时的 undefined。
 */
function credentialsSeam(ctx: unknown): CredentialSeam | undefined {
	try {
		const direct = (ctx as { credentials?: CredentialSeam } | null | undefined)?.credentials;
		if (direct !== undefined) return direct;
	} catch {
		// 未声明 inject 时属性读取会被拒绝，改走反射式读取。
	}
	try {
		return (ctx as { get?: (name: string) => unknown } | null | undefined)?.get?.("credentials") as CredentialSeam | undefined;
	} catch {
		return undefined;
	}
}

export async function resolveHostKey(
	ctx: unknown,
	provider: ProviderId,
	env: Readonly<Record<string, string | undefined>> = process.env,
	signal?: AbortSignal,
): Promise<string | undefined> {
	const ref = getProviderMetadata(provider).envVar;
	const direct = env[ref];
	if (typeof direct === "string" && direct.trim().length > 0) return direct.trim();
	// Cordis 只允许读取已声明 inject 的服务：本插件的注入面是 ["web"]，
	// 直接取 ctx.credentials 会抛 "without inject"，导致密钥永远解析不到、
	// 计费通道被静默跳过。先试属性，失败再走反射式 ctx.get()。
	const seam = credentialsSeam(ctx);
	if (typeof seam?.resolve !== "function" || signal?.aborted === true) return undefined;
	try {
		const found = await seam.resolve(ref);
		const value = found?.value;
		return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
	} catch {
		return undefined;
	}
}

/** 当前 DSH 会话的限流键；拿不到时退回全局键（所有调用方共享更严格的额度）。 */
function currentCallerKey(ctx: unknown): string {
	try {
		const get = (ctx as { get?: (name: string) => unknown }).get;
		const agents = typeof get === "function" ? get.call(ctx, "agents") as { currentInitiator?: () => unknown } | undefined : undefined;
		const initiator = agents?.currentInitiator?.();
		const session = (initiator as { session?: unknown } | undefined)?.session as {
			id?: unknown;
			sessionId?: unknown;
			header?: { id?: unknown };
		} | undefined;
		const id = session?.id ?? session?.sessionId ?? session?.header?.id;
		if (typeof id === "string" && id.length > 0 && id.length <= 200) return id;
		if (typeof id === "number" && Number.isFinite(id)) return String(id);
	} catch {
		// 宿主没有 agents 服务或读取失败时退回全局。
	}
	return "global";
}

function takeRateLimit(limiter: RateLimiter | undefined, callerKey: (() => string) | undefined): RateLimitDecision | undefined {
	if (limiter === undefined) return undefined;
	let key = "global";
	try {
		key = callerKey?.() ?? "global";
	} catch {
		// 读取会话失败时退回全局，不能因为限流键异常放行。
	}
	return limiter.take(key);
}

function rateLimitMessage(kind: "搜索" | "抓取", retryAfterMs: number): string {
	return `${kind}请求过于频繁，请 ${Math.max(1, Math.ceil(retryAfterMs / 1000))} 秒后重试`;
}

/** 读取本插件安装包的版本；读不到时返回 undefined，避免与远端版本误比较。 */
function currentPluginVersion(): string | undefined {
	try {
		const manifest = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version?: unknown };
		return typeof manifest.version === "string" ? manifest.version : undefined;
	} catch {
		return undefined;
	}
}

/** 校验跨域请求来源，只允许同源或无跨站头部的本地请求访问版本检查路由。 */
function isTrustedSameOrigin(headers: Readonly<Record<string, string | string[] | undefined>> | undefined): boolean {
	if (headers === undefined) return true;
	const origin = typeof headers.origin === "string" ? headers.origin : undefined;
	const host = typeof headers.host === "string" ? headers.host : undefined;
	if (origin !== undefined) {
		try {
			if (new URL(origin).host !== host) return false;
		} catch {
			return false;
		}
	}
	const site = typeof headers["sec-fetch-site"] === "string" ? headers["sec-fetch-site"] : undefined;
	if (site !== undefined && site !== "same-origin" && site !== "none") return false;
	return true;
}

/** 解析 `?force=1` 查询参数，手动点击「检查更新」时绕过 5 分钟缓存。 */
function forceRefreshRequested(url: unknown): boolean {
	if (typeof url !== "string") return false;
	try {
		return new URL(url, "http://localhost").searchParams.get("force") === "1";
	} catch {
		return false;
	}
}

/** 遵循官方 DSH_HOME 的路径规则，但不读取任何宿主配置或凭据文件。 */
export function defaultStateDirectory(env: Readonly<Record<string, string | undefined>> = process.env): string {
	const selected = env.DSH_HOME?.trim();
	const base = selected === undefined || selected.length === 0 ? join(homedir(), ".dsh") : selected;
	const expanded = base === "~" ? homedir() : base.startsWith("~/") || base.startsWith("~\\") ? join(homedir(), base.slice(2)) : base;
	return join(resolve(expanded), "config", "web-search");
}

/** 搜索提供方：把内核结果收敛为 DSH 的 `WebSearchResult`。 */
export class FreeFirstProvider implements WebSearchProvider {
	readonly id = PROVIDER_ID;
	/**
	 * 显示名与说明是宿主 0.2.2-rc.5 起新增的可选字段：支持的版本在提供方选择器里
	 * 展示它们，老版本直接忽略、退回显示 id，因此不需要运行时版本判断。
	 */
	readonly title = "匿名优先搜索";
	readonly description = {
		en: "Free-first search: anonymous channels (Exa, Parallel, Tavily, Firecrawl, TinyFish, SearXNG) run before anything billable; billable channels (Exa, Tavily, Parallel, Firecrawl, SerpApi) run only after billing is allowed and anonymous channels fail.",
		zh: "匿名优先搜索：先试 Exa、Parallel、Tavily、Firecrawl、TinyFish、SearXNG 等匿名通道；只有显式授权计费、且匿名通道全部失败后才用计费通道。",
		ja: "匿名優先検索：Exa、Parallel、Tavily、Firecrawl、TinyFish、SearXNG などの匿名チャネルを最初に試し、課金を明示的に許可したうえで匿名チャネルがすべて失敗した場合にのみ、課金チャネル（Exa、Tavily、Parallel、Firecrawl、SerpApi）を使用します。",
		es: "Búsqueda con prioridad a lo gratuito: los canales anónimos (Exa, Parallel, Tavily, Firecrawl, TinyFish, SearXNG) se ejecutan antes que cualquier opción facturable; los canales facturables (Exa, Tavily, Parallel, Firecrawl, SerpApi) solo se usan tras autorizar el cobro y cuando todos los canales anónimos fallan.",
		fr: "Recherche priorisant le gratuit : les canaux anonymes (Exa, Parallel, Tavily, Firecrawl, TinyFish, SearXNG) sont tentés avant toute option payante ; les canaux payants (Exa, Tavily, Parallel, Firecrawl, SerpApi) ne sont utilisés qu'après autorisation de facturation et si tous les canaux anonymes échouent.",
		de: "Kostenlose Suche zuerst: Anonyme Kanäle (Exa, Parallel, Tavily, Firecrawl, TinyFish, SearXNG) laufen vor allen kostenpflichtigen Optionen; kostenpflichtige Kanäle (Exa, Tavily, Parallel, Firecrawl, SerpApi) werden erst nach ausdrücklicher Freigabe und nur dann verwendet, wenn alle anonymen Kanäle fehlschlagen.",
		ru: "Поиск с приоритетом бесплатных каналов: анонимные каналы (Exa, Parallel, Tavily, Firecrawl, TinyFish, SearXNG) запускаются раньше платных; платные каналы (Exa, Tavily, Parallel, Firecrawl, SerpApi) используются только после явного разрешения оплаты и если все анонимные каналы не сработали.",
		pt: "Pesquisa com prioridade para o gratuito: canais anônimos (Exa, Parallel, Tavily, Firecrawl, TinyFish, SearXNG) rodam antes de qualquer opção cobrável; canais cobráveis (Exa, Tavily, Parallel, Firecrawl, SerpApi) só são usados após autorização de cobrança e se todos os canais anônimos falharem.",
	};
	private disposed = false;

	constructor(
		private readonly engine: SearchEngine,
		/** 计费通道的使用记录出口；只写日志，不进入模型可见正文。 */
		private readonly onKeyedUse?: (result: AnnotatedSearchResult) => void,
		private readonly rateLimiter?: RateLimiter,
		private readonly callerKey?: () => string,
	) {}

	available(): boolean {
		return !this.disposed;
	}

	async search(request: WebSearchRequest, signal?: AbortSignal): Promise<WebSearchResult> {
		if (this.disposed) throw new WebError("搜索提供方已关闭", "WEB_PROVIDER_UNAVAILABLE");
		const limited = takeRateLimit(this.rateLimiter, this.callerKey);
		if (limited !== undefined && !limited.allowed) throw new WebError(rateLimitMessage("搜索", limited.retryAfterMs), "WEB_SEARCH_RATE_LIMITED");
		try {
			const query = { query: request.query, ...(request.maxResults === undefined ? {} : { maxResults: request.maxResults }) };
			const engine = this.engine as Partial<DetailedSearchEngine>;
			// 匿名通道的结果保持原样不加噪；计费通道必须留下痕迹，否则扣费无人可见。
			if (typeof engine.searchAnnotated !== "function") {
				const plain = await this.engine.search(query, signal);
				return {
					...(plain.content === undefined ? {} : { content: plain.content }),
					sources: plain.sources,
					truncated: plain.truncated,
				};
			}
			const result = await engine.searchAnnotated(query, signal);
			// 计费事实写日志即可：content 是给模型的答案正文，塞通道说明会让它混进回答。
			if (result.channel === "key") this.onKeyedUse?.(result);
			return {
				...(result.content === undefined ? {} : { content: result.content }),
				sources: result.sources,
				truncated: result.truncated,
			};
		} catch (error) {
			// 不把底层异常或因果链带到宿主的会话与诊断中。
			throw new WebError(safeMessage(error), safeCode(error), { cause: undefined });
		}
	}

	async dispose(): Promise<void> {
		if (this.disposed) return;
		this.disposed = true;
		await this.engine.dispose();
	}
}

/**
 * 把「这次用了计费通道」写进宿主日志。
 *
 * 匿名结果不写（常态就是免费）；只有真的用了密钥通道才留一行，
 * 让人能在诊断里看出花钱了并核对本月额度余量。
 */
function logChannelUse(ctx: { readonly logger?: { info?: (message: string) => void } | undefined }, result: AnnotatedSearchResult): void {
	const budget = result.exaBudget;
	const detail = budget === undefined
		? `计费通道 ${result.backend}`
		: budget.limitUsd === 0
			? `计费通道 ${result.backend}（本月已用 $${budget.spentUsd.toFixed(2)}，不设上限）`
			: `计费通道 ${result.backend}（本月已用 $${budget.spentUsd.toFixed(2)} / $${budget.limitUsd.toFixed(0)}，剩余 $${budget.remainingUsd.toFixed(2)}）`;
	try {
		ctx.logger?.info?.(`[dsh-web-search] ${detail}`);
	} catch {
		// 诊断失败不影响搜索。
	}
}

/** 对外展示的地址：只保留 origin 与 pathname，不泄露查询串与片段。 */
function displayUrl(value: string): string {
	try {
		return safeDisplayUrl(new URL(value));
	} catch {
		return "";
	}
}

/** 抓取提供方：非 2xx 是结果而不是异常，符合 DSH 对抓取层的约定。 */
export class LocalFirstFetchProvider implements WebFetchProvider {
	readonly id = FETCH_PROVIDER_ID;
	/** 见 `FreeFirstProvider.title`：老版本宿主忽略这两个可选字段。 */
	readonly title = "本地直连抓取";
	readonly description = {
		en: "Fetches public URLs directly from this machine: no scripts, no cookies, no credentials, and no remote fallback. Private, loopback and cloud-metadata addresses are refused; a non-2xx response is returned as a result.",
		zh: "本地直连抓取：不执行网页脚本、不携带 Cookie 或凭据，也没有远程回退；拒绝私有、回环与云元数据地址，非 2xx 响应作为结果返回。",
		ja: "ローカルから公開 URL を直接取得します。スクリプト、Cookie、認証情報は使わず、リモートへのフォールバックもありません。プライベート、ループバック、クラウドメタデータのアドレスは拒否し、2xx 以外の応答は結果として返します。",
		es: "Obtiene URL públicas directamente desde esta máquina: sin scripts, cookies, credenciales ni respaldo remoto. Rechaza direcciones privadas, de bucle local y de metadatos en la nube; una respuesta que no sea 2xx se devuelve como resultado.",
		fr: "Récupère directement des URL publiques depuis cette machine : sans scripts, cookies, identifiants ni repli distant. Refuse les adresses privées, de bouclage et de métadonnées cloud ; une réponse non 2xx est renvoyée comme résultat.",
		de: "Ruft öffentliche URLs direkt von diesem Rechner ab: keine Skripte, Cookies, Anmeldedaten und kein Remote-Fallback. Private, Loopback- und Cloud-Metadaten-Adressen werden abgelehnt; eine Nicht-2xx-Antwort wird als Ergebnis zurückgegeben.",
		ru: "Загружает публичные URL напрямую с этой машины: без скриптов, cookie, учётных данных и удалённого резерва. Приватные адреса, адреса обратной петли и метаданных облака отклоняются; ответ с кодом не 2xx возвращается как результат.",
		pt: "Busca URLs públicas diretamente desta máquina: sem scripts, cookies, credenciais ou fallback remoto. Endereços privados, de loopback e de metadados da nuvem são recusados; uma resposta não 2xx é retornada como resultado.",
	};
	private disposed = false;
	/** 在途抓取的取消控制器：卸载时必须一并撤销，否则旧请求仍会返回正文。 */
	private readonly active = new Set<AbortController>();

	constructor(
		private readonly config: ReturnType<typeof readWebFetchConfig>,
		/** 传输层依赖：生产用默认实现，测试可注入离线替身。 */
		private readonly dependencies: FetchDependencies = {},
		private readonly rateLimiter?: RateLimiter,
		private readonly callerKey?: () => string,
	) {}

	available(): boolean {
		return !this.disposed;
	}

	async fetch(request: WebFetchRequest, signal?: AbortSignal): Promise<WebFetchResult> {
		if (this.disposed) throw new WebError("抓取提供方已关闭", "WEB_PROVIDER_UNAVAILABLE");
		const limited = takeRateLimit(this.rateLimiter, this.callerKey);
		if (limited !== undefined && !limited.allowed) throw new WebError(rateLimitMessage("抓取", limited.retryAfterMs), "WEB_FETCH_RATE_LIMITED");
		const controller = new AbortController();
		this.active.add(controller);
		const forward = (): void => controller.abort();
		signal?.addEventListener("abort", forward, { once: true });
		if (signal?.aborted === true) controller.abort();
		try {
			const outcome = await fetchPage({ url: request.url }, this.config, this.dependencies, controller.signal);
			// 取消可能晚于响应到达：卸载后不得再把正文交出去。
			if (this.disposed) throw new WebError("抓取提供方已关闭", "WEB_PROVIDER_UNAVAILABLE");
			return {
				url: outcome.finalUrl,
				statusCode: outcome.statusCode,
				body: { kind: "text", content: outcome.markdown },
				truncated: outcome.truncated,
			};
		} catch (error) {
			if (this.disposed) throw new WebError("抓取提供方已关闭", "WEB_PROVIDER_UNAVAILABLE");
			// DSH 要求：成功取回的非 2xx 响应是结果；只有无法安全取回才是 WebError。
			if (error instanceof FetchError && error.options?.statusCode !== undefined) {
				// 错误状态同样要报告**最终**地址：重定向后报错时不能退回初始地址。
				// 地址必须在对外边界脱敏：完整 URL 可能带签名或 token 查询串，
				// 成功路径只用 origin+pathname，错误路径不能反而泄露更多。
				return {
					url: displayUrl(error.options.finalUrl ?? request.url),
					statusCode: error.options.statusCode,
					body: { kind: "text", content: "" },
					truncated: false,
				};
			}
			throw new WebError(fetchMessage(error), fetchCode(error));
		} finally {
			signal?.removeEventListener("abort", forward);
			this.active.delete(controller);
		}
	}

	dispose(): void {
		this.disposed = true;
		// 卸载即撤销全部在途请求。
		for (const controller of this.active) controller.abort();
		this.active.clear();
	}
}

const SEARCH_CODES = new Set([
	"invalid_config", "invalid_request", "response_too_large", "timeout", "aborted",
	"quota_preflight", "invalid_key", "rate_limited", "network_error", "protocol_error", "budget_exhausted",
]);

function safeCode(error: unknown): string {
	// 内核的稳定错误码优先：DISPOSED / TIMEOUT / ABORTED 等必须原样透出，
	// 否则宿主无法区分"已卸载"和"搜索失败"。
	const stable = (error as { code?: unknown } | null)?.code;
	if (stable === "DISPOSED" || stable === "TIMEOUT" || stable === "ABORTED" || stable === "INVALID_REQUEST" || stable === "INVALID_CONFIG" || stable === "INVALID_KEY") {
		return stable;
	}
	const kind = (error as { kind?: unknown } | null)?.kind;
	return typeof kind === "string" && SEARCH_CODES.has(kind) ? `WEB_SEARCH_${kind.toUpperCase()}` : "WEB_SEARCH_FAILED";
}

function safeMessage(error: unknown): string {
	const message = error instanceof Error ? error.message : "";
	return message.length === 0 ? "搜索失败" : message.slice(0, 500);
}

function fetchCode(error: unknown): string {
	return error instanceof FetchError ? `WEB_FETCH_${error.kind.toUpperCase()}` : "WEB_FETCH_FAILED";
}

function fetchMessage(error: unknown): string {
	return error instanceof FetchError ? error.message : "抓取失败";
}

/**
 * 注册成功后核对宿主实际生效的提供方选择（DSH 0.2.2 起官方默认搜索改用自家
 * API；本插件依赖 bundle patch 显式选中自己的 id）。不一致只告警、不抛错：
 * 用户可能有意改选官方提供方，插件理应安静地让位，但「装了却没生效」必须可见。
 *
 * 读取失败（宿主没有暴露 config、Volatile 形状不同）时保持静默 —— 这是一条
 * 诊断，不是新的宿主契约要求。
 */
function warnIfNotSelected(ctx: { readonly logger?: { warn?: (message: string) => void } | undefined }, web: unknown): void {
	try {
		// 宿主的 config 在类型上是 private；这里只做运行时读取，不依赖公开类型。
		const holder = web as {
			readonly config?: { readonly searchProvider?: { get?: () => unknown }; readonly fetchProvider?: { get?: () => unknown } } | undefined;
		} | null | undefined;
		// logger 挂在 Cordis 的 ctx 上，不在 web 服务上（web 内部用的是 this.ctx.logger）。
		const logger = ctx.logger;
		if (typeof logger?.warn !== "function") return;
		const selectedSearch = typeof holder?.config?.searchProvider?.get === "function" ? holder.config.searchProvider.get() : undefined;
		const selectedFetch = typeof holder?.config?.fetchProvider?.get === "function" ? holder.config.fetchProvider.get() : undefined;
		// 环境变量是官方文档里的等价来源（不是隐藏优先级链），一并认。
		const envSearch = typeof process === "undefined" ? undefined : process.env.DSH_WEB_SEARCH_PROVIDER;
		const envFetch = typeof process === "undefined" ? undefined : process.env.DSH_WEB_FETCH_PROVIDER;
		const search = selectedSearch ?? envSearch;
		const fetch = selectedFetch ?? envFetch;
		if (search !== undefined && search !== PROVIDER_ID) {
			logger.warn(`dsh-web-search: 当前搜索提供方是「${String(search)}」，本插件的 ${PROVIDER_ID} 已注册但未被选中；如需启用请让 profile 补丁的 web.searchProvider 指向 ${PROVIDER_ID}`);
		}
		if (fetch !== undefined && fetch !== FETCH_PROVIDER_ID) {
			logger.warn(`dsh-web-search: 当前抓取提供方是「${String(fetch)}」，本插件的 ${FETCH_PROVIDER_ID} 已注册但未被选中；如需启用请让 profile 补丁的 web.fetchProvider 指向 ${FETCH_PROVIDER_ID}`);
		}
	} catch {
		// 诊断失败不影响插件本身。
	}
}

/**
 * 注册成功后的正向诊断：宿主日志里能直接确认「插件已加载、两个提供方已注册」。
 *
 * 只靠 {@link warnIfNotSelected} 的告警无法区分「插件没加载」和「加载了但没被
 * 选中」——前者会让 DSH 在调用时抛出 `configured web provider ... is not
 * registered`，那正是需要这条日志来对照的情形。日志写入失败不影响注册结果。
 */
function logRegistered(ctx: { readonly logger?: { info?: (message: string) => void } | undefined }): void {
	try {
		ctx.logger?.info?.(`dsh-web-search: 已注册搜索提供方 ${PROVIDER_ID} 与抓取提供方 ${FETCH_PROVIDER_ID}`);
	} catch {
		// 诊断失败不影响插件本身。
	}
}

/** 测试用依赖注入不进入宿主配置，不调用真实凭据服务。 */
export function createPlugin(dependencies: { fetch?: typeof globalThis.fetch; env?: Readonly<Record<string, string | undefined>>; resolveKey?: Parameters<typeof createSearchEngine>[1] extends infer D ? (D extends { resolveKey?: infer R } ? R : never) : never; clock?: () => number } = {}) {
	return {
		name,
		inject,
		Config,
		apply(ctx: Context, config: DshConfig = {}): void {
			// 使用宿主提供的注册接口，不按单一版本号分支，也不自动安装或替换宿主依赖。
			const web = ctx.web;
			if (typeof web?.registerSearchProvider !== "function" || typeof web?.registerFetchProvider !== "function") {
				throw new WebError("当前宿主缺少网页搜索或抓取注册接口", "WEB_SEARCH_UNSUPPORTED_HOST");
			}
			const stateDirectory = config.stateDirectory ?? defaultStateDirectory(dependencies.env);
			// 关联 Cordis 4.3+ 的 Fiber.signal（旧版 Cordis 4.1/4.2 退回到 ctx.effect 清理），
			// 插件卸载或热重载时立即中止在途的 GitHub 版本检查，避免悬挂到 12 秒超时。
			const lifecycleController = new AbortController();
			const fiberSignal = (ctx as { readonly fiber?: { readonly signal?: AbortSignal } }).fiber?.signal;
			const onFiberAbort = (): void => lifecycleController.abort();
			if (fiberSignal !== undefined) {
				if (fiberSignal.aborted) lifecycleController.abort();
				else fiberSignal.addEventListener("abort", onFiberAbort, { once: true });
			}
			const updateChecker = createGithubUpdateChecker({ signal: lifecycleController.signal });
			const pluginVersion = currentPluginVersion();
			if (typeof stateDirectory !== "string" || stateDirectory.length === 0 || !isAbsolute(stateDirectory)) {
				throw new WebError("冷却状态目录必须为绝对路径", "WEB_SEARCH_INVALID_CONFIG");
			}
			const rateLimiter = createRateLimiter({
				perMinute: config.rateLimitPerMinute ?? 60,
				burst: config.rateLimitBurst ?? 30,
				...(dependencies.clock === undefined ? {} : { now: dependencies.clock }),
			});
			const callerKey = (): string => currentCallerKey(ctx);
			// 环境变量优先，其次 DSH 凭据域；测试注入的解析器保持最高优先级。
			const env = dependencies.env ?? process.env;
			const resolveKey = dependencies.resolveKey ?? ((provider: ProviderId, signal: AbortSignal) => resolveHostKey(ctx, provider, env, signal));
			let engine: SearchEngine;
			try {
				// 该字段 volatile，引擎每轮重新读取；构造值只作为初值。
				const allowBillableLive = (): boolean => readFlag(config.allowBillable);
				engine = createSearchEngine({
					allowBillable: readFlag(config.allowBillable),
					...(config.timeoutMs === undefined ? {} : { timeoutMs: config.timeoutMs }),
					...(config.totalTimeoutMs === undefined ? {} : { totalTimeoutMs: config.totalTimeoutMs }),
					...(config.maxResponseBytes === undefined ? {} : { maxResponseBytes: config.maxResponseBytes }),
					...(config.maxChars === undefined ? {} : { maxChars: config.maxChars }),
					...(config.retries === undefined ? {} : { retries: config.retries }),
					...(config.cooldownOverrideMs === undefined ? {} : { cooldownOverrideMs: config.cooldownOverrideMs }),
					...(config.cacheTtlMs === undefined ? {} : { cacheTtlMs: config.cacheTtlMs }),
					...(config.exaMonthlyBudgetUsd === undefined ? {} : { exaMonthlyBudgetUsd: config.exaMonthlyBudgetUsd }),
	...(config.exaDailyBudgetUsd === undefined ? {} : { exaDailyBudgetUsd: config.exaDailyBudgetUsd }),
	...(config.billableRequiresBudget === undefined ? {} : { billableRequiresBudget: config.billableRequiresBudget }),
	...(config.anonymousConcurrency === undefined ? {} : { anonymousConcurrency: config.anonymousConcurrency }),
	...(config.anonymousHedge === undefined ? {} : { anonymousHedge: config.anonymousHedge }),
					...(config.providerAffinity === undefined ? {} : { providerAffinity: config.providerAffinity }),
	...(config.anonymousHedgeDelayMs === undefined ? {} : { anonymousHedgeDelayMs: config.anonymousHedgeDelayMs }),
					...(config.searxngUrl === undefined || config.searxngUrl.trim().length === 0 ? {} : { searxngBaseUrl: config.searxngUrl }),
					stateDirectory,
				}, {
					...(dependencies.fetch === undefined ? {} : { fetch: dependencies.fetch }),
					...(dependencies.env === undefined ? {} : { env: dependencies.env }),
					resolveKey: resolveKey as never,
					allowBillableLive,
					// debugTiming 是 volatile 字段（插件页可实时写回），因此回调始终注册、
					// 每次事件重读开关；关闭时只多一次布尔读取，不产生任何 I/O。
					onTiming: (event) => {
						if (!readFlag(config.debugTiming)) return;
						logTiming(ctx, event, join(stateDirectory, "timing.log"));
					},
					...(dependencies.clock === undefined ? {} : { clock: dependencies.clock }),
				});
			} catch {
				throw new WebError("插件配置无效", "WEB_SEARCH_INVALID_CONFIG");
			}
			const provider = new FreeFirstProvider(engine, (result) => logChannelUse(ctx, result), rateLimiter, callerKey);
			const fetchConfig = readWebFetchConfig({
				PI_WEB_FETCH_TIMEOUT_MS: String(config.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS),
				PI_WEB_FETCH_MAX_RESPONSE_BYTES: String(config.fetchMaxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES),
				PI_WEB_FETCH_MAX_CHARS: String(config.fetchMaxChars ?? DEFAULT_FETCH_MAX_CHARS),
				PI_WEB_FETCH_MAX_REDIRECTS: String(config.fetchMaxRedirects ?? DEFAULT_FETCH_MAX_REDIRECTS),
			});
			const fetcher = new LocalFirstFetchProvider(fetchConfig, undefined, rateLimiter, callerKey);
			// 只给插件页用：不额外生成「设置 → 内置插件」里的自动页面，避免同一个开关出现两处。
			try {
				const settings = (ctx as { get?: (name: string) => unknown }).get?.("settings");
				(settings as { configure?: (policy: { auto?: boolean }) => unknown } | undefined)?.configure?.({ auto: false });
			} catch {
				// 宿主没有该服务或已有策略：保持默认行为。
			}
			let unregisterSearch: (() => void) | undefined;
			let unregisterFetch: (() => void) | undefined;
			try {
				unregisterSearch = web.registerSearchProvider(provider);
				unregisterFetch = web.registerFetchProvider(fetcher);
			} catch (error) {
				// 注册表不能留下「已注册但已 dispose」的死提供方：fetch 注册失败时
				// 先撤销已成功的 search 注册，再释放两个实例。
				try {
					unregisterSearch?.();
				} catch {
					// 撤销失败不掩盖原始错误。
				}
				void provider.dispose().catch(() => undefined);
				fetcher.dispose();
				throw error;
			}
			// DSH 0.2.2 起官方默认搜索切到自家 API（base bundle 的 web 行会给出
			// searchProvider / fetchProvider）。本插件靠 bundle patch 显式选中
			// free-first / local-first；一旦补丁没有真正生效（被删改、补丁层顺序
			// 变化、或被官方默认覆盖），提供方虽然注册成功却永远不会被选中 ——
			// 静默失效且没有任何报错。注册后读回宿主实际生效的选择，不一致就明确
			// 告警，把「看起来装了、其实没用」变成可见的诊断。
			// 先记一条正向日志：宿主日志里能直接确认本进程确实加载了插件，
			// 而不是只能靠「未被选中」的告警反推；没有这条就说明条目没加载。
			logRegistered(ctx);
			warnIfNotSelected(ctx, web);
			// 卸载清理必须无条件注册，不能挂在 webServer 注入判断之后；
			// 否则最小上下文或无 webServer 的部署会漏掉 dispose 与注销回调。
			if (typeof ctx.effect === "function") {
				ctx.effect(() => async () => {
					fiberSignal?.removeEventListener("abort", onFiberAbort);
					lifecycleController.abort();
					unregisterSearch?.();
					unregisterFetch?.();
					await provider.dispose();
					fetcher.dispose();
				}, "web-search.lifecycle");
			}
			// 插件页要显示「本月已用 / 剩余」，而额度快照只存在于宿主进程里。
			// webServer 可能晚于本插件挂载，因此用 ctx.inject 等服务就绪再注册；
			// 没有该服务的部署（例如 Electron 的 file:// 页面）不会注册，面板自动隐藏。
			// 测试用的上下文替身没有 inject：那种场景不需要路由，直接跳过。
			const inject = (ctx as { inject?: (deps: string[], fn: (inner: typeof ctx) => void) => unknown }).inject;
			if (typeof inject !== "function") return;
			ctx.inject(["webServer"], (webCtx) => {
				type RequestLike = { method?: string; url?: string; headers?: Record<string, string | string[] | undefined> };
				type ResponseLike = {
					statusCode?: number;
					writeHead?: (status: number, headers: Record<string, string | number>) => void;
					setHeader?: (name: string, value: string) => void;
					end?: (body: string) => void;
				};
				type RouteLike =
					| { kind: "exact"; path: string; resource: () => Response | Promise<Response> }
					| { kind: "exact"; path: string; handler: (request: RequestLike, response: ResponseLike) => void | Promise<void> };
				const server = webCtx.get("webServer") as { register: (route: RouteLike) => () => void } | undefined;
				if (server === undefined || typeof server.register !== "function") return;
				const register = server.register.bind(server);
				const json = (value: unknown, status = 200): Response => new Response(JSON.stringify(value), {
					status,
					headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
				});
				const writeJson = (response: ResponseLike, status: number, value: unknown, options: { head?: boolean; allow?: string } = {}): void => {
					const body = JSON.stringify(value);
					const headers: Record<string, string | number> = {
						"content-type": "application/json; charset=utf-8",
						"cache-control": "no-store",
						"content-length": Buffer.byteLength(body),
						...(options.allow === undefined ? {} : { allow: options.allow }),
					};
					if (typeof response.writeHead === "function") {
						response.writeHead(status, headers);
					} else {
						response.statusCode = status;
						response.setHeader?.("content-type", "application/json; charset=utf-8");
						response.setHeader?.("cache-control", "no-store");
						if (options.allow !== undefined) response.setHeader?.("allow", options.allow);
					}
					response.end?.(options.head === true ? "" : body);
				};
				const rejectUnauthorized = (request: RequestLike, response: ResponseLike, head = false): boolean => {
					const connection = (webCtx as { get?: (name: string) => unknown }).get?.("connection") as {
						requestRejection?: (req: RequestLike) => number | undefined;
					} | undefined;
					const rejection = connection?.requestRejection?.(request);
					if (rejection !== undefined) {
						writeJson(response, rejection, { ok: false, error: rejection === 401 ? "unauthorized" : "forbidden" }, { head });
						return true;
					}
					if (!isTrustedSameOrigin(request.headers)) {
						writeJson(response, 403, { ok: false, error: "forbidden" }, { head });
						return true;
					}
					return false;
				};
				const engineLike = engine as Partial<DetailedSearchEngine>;
				webCtx.effect(
					() => register({ kind: "exact", path: "/web-search/exa-budget", resource: () => json(engineLike.exaBudgetInfo?.() ?? null) }),
					"web-search: budget route",
				);
				// 只读检查 GitHub main 的最新 commit/版本；支持 ?force=1 绕过缓存，带同源与连接鉴权校验。
				webCtx.effect(
					() => register({
						kind: "exact",
						path: "/web-search/github-update",
						handler: async (request, response) => {
							const head = request.method === "HEAD";
							try {
								if (request.method !== "GET" && !head) {
									writeJson(response, 405, { ok: false, error: "method not allowed" }, { allow: "GET, HEAD" });
									return;
								}
								if (rejectUnauthorized(request, response, head)) return;
								const info = await updateChecker.check({ force: forceRefreshRequested(request.url) });
								// installed 取磁盘上安装包的版本：手动替换安装包后、宿主尚未重启时也能如实报告。
								// running 只在二者不一致时返回，界面据此提示「重启 DSH 后生效」。
								const onDiskVersion = currentPluginVersion() ?? pluginVersion;
								writeJson(response, 200, {
									...info,
									...(onDiskVersion === undefined ? {} : { installed: onDiskVersion }),
									...(pluginVersion === undefined || pluginVersion === onDiskVersion ? {} : { running: pluginVersion }),
								}, { head });
							} catch (error) {
								const message = error instanceof Error ? error.message.slice(0, 300) : "GitHub 检查失败";
								writeJson(response, 502, { error: message }, { head });
							}
						},
					}),
					"web-search: github update route",
				);
				// 清除冷却必须允许 POST，并沿用同样的连接鉴权与同源校验，防止跨站请求触发状态变更。
				webCtx.effect(
					() => register({
						kind: "exact",
						path: "/web-search/clear-cooldown",
						handler: async (request, response) => {
							if (request.method !== "POST") {
								writeJson(response, 405, { ok: false, error: "method not allowed" }, { allow: "POST" });
								return;
							}
							if (rejectUnauthorized(request, response)) return;
							const clear = (engine as Partial<DetailedSearchEngine>).clearCooldowns;
							if (typeof clear !== "function") {
								writeJson(response, 200, { cleared: 0 });
								return;
							}
							try {
								const cleared = await clear.call(engine);
								writeJson(response, 200, { cleared });
							} catch {
								writeJson(response, 500, { cleared: 0 });
							}
						},
					}),
					"web-search: cooldown route",
				);
			});
		},
	};
}

/** 默认导出遵循官方宿主插件的命名导出约定。 */
export function apply(ctx: Context, config: DshConfig = {}): void {
	createPlugin().apply(ctx, config);
}

export type { SearchOutcomeResult, AnnotatedSearchResult };
export { clampResults, renderOutcome };
