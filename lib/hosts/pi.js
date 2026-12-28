/**
 * Pi 宿主适配层：注册 `web_search` 与 `/web-search-auth`。
 *
 * 执行逻辑全部委托给宿主无关内核 {@link createSearchEngine}；本层只保留
 * Pi 特有的三件事：凭据解析（环境变量 / 系统密钥库）、正文落盘、details 形态。
 * 路由、重试、额度预检、冷却、脱敏与渲染都只有内核一份实现。
 *
 * @module dsh-web-search/hosts/pi
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { createSecretStore } from "../auth/credentials.js";
import { registerAuthCommand } from "./pi-auth-ui.js";
import { KEY_BACKENDS, resolveBackendKey } from "../auth/resolve.js";
import { getRoutingStatus, readRoutingConfig } from "../search/routing.js";
import { createQuotaManager } from "../quota/core.js";
import { safeSlice } from "../shared/truncate.js";
import { createPrivateQuotaStateStore } from "../quota/state-store.js";
import { clampResults, createSearchEngine, createSearchRuntimeState, MAX_QUERY_CHARS, renderOutcome, redactSecrets } from "../search/engine.js";
import { getProviderMetadata, isProviderId } from "../search/registry.js";
import { selectableProviders } from "../search/selectable.js";
import { readMaxResponseBytes } from "../shared/response-body.js";
import { readSearchRequestConfig } from "../search/config.js";
import { clipDiagnostic, MAX_FAILURE_SUMMARY_CHARS } from "../search/core.js";
import { discardSpillFile, spillFullText } from "../search/spill-store.js";
/** 默认返回条数。 */
const DEFAULT_NUM_RESULTS = 8;
/** 模型可见正文上限，超出部分被截断并显式告知模型。 */
const MAX_TEXT_CHARS = 24_000;
/**
 * 注册期只能读一次「当前是否授权计费」，用来裁剪 provider 枚举。
 *
 * schema 在模块加载时求值，配置非法时不能抛出：那会让整个扩展加载失败，
 * 连 web_search / web_fetch 都不再注册。退回匿名后，精确的报错由工具调用
 * 路径给出（那里会指名具体环境变量）。
 */
function initialAllowBillable(env) {
    try {
        return readRoutingConfig(env).allowBillable;
    }
    catch {
        return false;
    }
}
/** `web_search` 的结构化输出 Schema（Pi 1.9+ Codemode 与 `pi.getAllTools()` 契约）。 */
export const WebSearchOutputSchema = Type.Object({
    query: Type.String(),
    provider: Type.String(),
    channel: Type.Union([Type.Literal("free"), Type.Literal("key")]),
    accessTier: Type.Union([Type.Literal("anonymous"), Type.Literal("billable")]),
    sourceCount: Type.Integer({ minimum: 0 }),
    sources: Type.Array(Type.Object({
        url: Type.String(),
        title: Type.Optional(Type.String()),
        snippet: Type.Optional(Type.String()),
        publishedAt: Type.Optional(Type.String()),
    })),
    truncated: Type.Boolean(),
    fullTextPath: Type.Optional(Type.String()),
    fullTextComplete: Type.Optional(Type.Boolean()),
    quotaWarning: Type.Optional(Type.String()),
});
/** 注册期构建工具参数表，读取当下环境变量而非冻结在模块加载时刻。 */
function createWebSearchParams(env = process.env) {
    return Type.Object({
        query: Type.String({
            description: "The query. Describe the page you want in natural language instead of stacking keywords, e.g. 'a blog post comparing React and Vue performance'.",
            maxLength: MAX_QUERY_CHARS,
        }),
        maxResults: Type.Optional(Type.Integer({
            description: `Number of results to return. Defaults to ${DEFAULT_NUM_RESULTS}.`,
            minimum: 1,
            maximum: 20,
        })),
        provider: Type.Optional(Type.Union([Type.Literal("auto"), ...selectableProviders(env, { allowBillable: initialAllowBillable(env) }).map((backend) => Type.Literal(backend))], {
            description: "先按固定顺序尝试所有匿名通道；仅在显式授权后逐个尝试可能计费的 Key 通道。",
        })),
    });
}
/** 统一创建可被运行时识别的取消错误，不传播底层错误文本。 */
function createAbortError() {
    return new DOMException("web_search aborted", "AbortError");
}
/** 取消状态可在异步等待期间改变，每次检查都重新读取。 */
function isAborted(signal) {
    return signal?.aborted === true;
}
/**
 * 把内核的持久化警告翻译成面向用户的固定文案。
 *
 * 预算耗尽导致的跳过与写盘失败要能区分：前者是"本次没写"，后者是"写不进去"。
 */
function quotaWarningText(warnings) {
    if (warnings.includes("QUOTA_STATE_FLUSH_TIMEOUT"))
        return "额度状态写入跳过：整次调用总时间预算已用尽";
    return `额度状态写入退化：${warnings.join(", ")}`;
}
/** Pi 端的默认状态目录：`$PI_AGENT_DIR/config/web-search`。 */
export function piStateDirectory() {
    return join(getAgentDir(), "config", "web-search");
}
/** 目录不可创建时内核会降级为进程内状态，搜索本身仍然可用。 */
function ensureStateDirectory(path) {
    try {
        mkdirSync(path, { recursive: true, mode: 0o700 });
    }
    catch {
        // 保持降级语义，不阻断搜索。
    }
    return path;
}
/** 注册 `web_search` 工具与 `/web-search-auth` 命令。 */
export default function piWebSearch(pi, options = {}) {
    const store = options.credentialStore ?? createSecretStore();
    const channelHealth = options.channelHealth;
    // 任一依赖被注入都说明调用方自己掌管状态：此时不得产生宿主目录副作用。
    const injectedTestBoundary = options.credentialStore !== undefined
        || options.channelHealth !== undefined
        || options.quotaManager !== undefined;
    const quotaManager = options.quotaManager ?? createQuotaManager(injectedTestBoundary
        ? { ...(options.quotaClock === undefined ? {} : { clock: options.quotaClock }) }
        : {
            stateStore: createPrivateQuotaStateStore(piStateDirectory()),
            ...(options.quotaClock === undefined ? {} : { clock: options.quotaClock }),
        });
    // 跨调用复用结果缓存、延迟样本与通道粘性；按插件实例隔离，测试互不串扰。
    const runtimeState = createSearchRuntimeState();
    registerAuthCommand(pi, store, () => getRoutingStatus(readRoutingConfig(), channelHealth?.snapshot().channels ?? [], quotaManager.snapshot()));
    pi.registerTool({
        name: "web_search",
        label: "Web Search",
        description: "先尝试匿名搜索；所有已配置 API Key 均按可能计费处理，额度预检不代表免费。只有显式授权后才使用 Key 通道；返回可引用来源。",
        promptSnippet: "Search the web anonymously first (Exa/Parallel/Tavily/Firecrawl/TinyFish/SearXNG) and return citeable sources.",
        promptGuidelines: [
            "Describe the page or facts you want in natural language; use site: or -site: to scope domains when helpful.",
            "Prefer web_search for discovery, then web_fetch when you need the full text of a specific public URL.",
        ],
        parameters: createWebSearchParams(),
        outputSchema: WebSearchOutputSchema,
        annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
        async execute(_toolCallId, params, signal) {
            // 执行全部委托给宿主无关内核；本层只保留 Pi 特有的三件事：
            // 凭据解析（环境变量 / 系统密钥库）、落盘回调、以及 details 形态。
            if (isAborted(signal))
                throw createAbortError();
            const routing = readRoutingConfig();
            const query = params.query.trim();
            if (query.length === 0)
                throw new Error("query must not be empty");
            // 请求校验必须先于凭据访问：超长查询不该触发一次密钥库读取。
            if (query.length > MAX_QUERY_CHARS)
                throw new Error(`query 不得超过 ${MAX_QUERY_CHARS} 个字符`);
            const provider = params.provider ?? "auto";
            if (provider !== "auto" && !isProviderId(provider))
                throw new Error("未知的搜索后端");
            const numResults = clampResults(params.maxResults);
            // 配置必须在读取任何凭据与发送任何请求之前完成校验：
            // 非法配置不应触发密钥库访问，也不应产生网络流量。
            const requestConfig = readSearchRequestConfig();
            const maxResponseBytes = readMaxResponseBytes();
            // 兼容旧式通道健康状态：注入时先按它短路，避免冷却期仍然发请求。
            if (channelHealth !== undefined) {
                const candidate = provider === "auto" ? "exa" : provider;
                const cooldown = channelHealth.getCooldown(candidate, routing.allowBillable ? "key" : "free")
                    ?? channelHealth.getCooldown(candidate, "free");
                if (cooldown !== undefined && routing.allowBillable !== true) {
                    throw new Error(`通道正在冷却，剩余约 ${Math.ceil(cooldown.remainingMs / 1000)} 秒；本次未发送网络请求`);
                }
            }
            // 仅在匿名通道全部失败、进入计费阶段时才延迟解析密钥；记录本次解析到的凭据供外层统一脱敏。
            const secrets = [];
            const keyProviders = (provider === "auto"
                ? KEY_BACKENDS
                : KEY_BACKENDS.filter((backend) => backend === provider));
            const exaDailyBudgetUsd = requestConfig.exaDailyBudgetUsd !== undefined
                ? requestConfig.exaDailyBudgetUsd
                : requestConfig.exaMonthlyBudgetUsd === 0 ? 0 : undefined;
            const engine = createSearchEngine({
                // 复用常驻管理器与运行时状态：菜单、缓存、p95 延迟与通道粘性跨调用连续生效。
                quotaManager,
                runtimeState,
                allowBillable: routing.allowBillable,
                timeoutMs: Math.min(requestConfig.timeoutMs, requestConfig.totalTimeoutMs),
                totalTimeoutMs: requestConfig.totalTimeoutMs,
                maxResponseBytes,
                maxChars: MAX_TEXT_CHARS,
                retries: requestConfig.retries,
                cacheTtlMs: requestConfig.cacheTtlMs,
                exaMonthlyBudgetUsd: requestConfig.exaMonthlyBudgetUsd,
                ...(exaDailyBudgetUsd === undefined ? {} : { exaDailyBudgetUsd }),
                anonymousHedge: requestConfig.anonymousHedge,
                ...(requestConfig.searxngBaseUrl === undefined ? {} : { searxngBaseUrl: requestConfig.searxngBaseUrl }),
                // 只有真正走磁盘持久化时才创建宿主目录：
                // 注入内存管理器或测试替身时不应产生任何文件系统副作用。
                ...(injectedTestBoundary ? {} : { stateDirectory: ensureStateDirectory(piStateDirectory()) }),
                ...(routing.cooldownOverrideMs === undefined ? {} : { cooldownOverrideMs: routing.cooldownOverrideMs }),
            }, {
                resolveKey: async (backend, keySignal) => {
                    const found = await resolveBackendKey(backend, store, keySignal);
                    if (found !== undefined && found.length > 0)
                        secrets.push(found);
                    return found;
                },
                keyProviders,
                // Pi 的历史行为：允许粘贴含空格的密钥，并把脱敏后的底层诊断带进错误。
                allowWhitespaceKeys: true,
                includeErrorDetail: true,
                // 沿用 Pi 进程的 fetch：测试与宿主都可能替换 globalThis.fetch，
                // 内核默认的私有 undici 实例会绕过它们。
                fetch: globalThis.fetch,
                ...(options.quotaClock === undefined ? {} : { clock: options.quotaClock }),
            });
            try {
                const outcome = await engine.searchWithSpill({ query, maxResults: numResults, provider }, (text) => spillFullText(text), signal, 
                // 落盘被取消时后台可能仍会完成写入，按路径回收那份残留文件。
                (path) => { void discardSpillFile(path).catch(() => undefined); });
                if (isAborted(signal))
                    throw createAbortError();
                // 先补记本次调用中失败过的通道，再清除成功通道的冷却：
                // 匿名限流后切到 Key 成功时，匿名通道的冷却记录必须保留。
                if (channelHealth !== undefined) {
                    for (const failure of outcome.failures) {
                        const reason = failure.kind === "rate_limited" ? "rate_limited" : failure.kind === "quota_exhausted" ? "quota_exhausted" : undefined;
                        if (reason === undefined)
                            continue;
                        const keyed = failure.label.endsWith("(key)");
                        channelHealth.recordFailure(failure.label.replace(/\(key\)$/u, ""), keyed ? "key" : "free", reason, {
                            ...(failure.retryAfterMs === undefined ? {} : { retryAfterMs: failure.retryAfterMs }),
                        });
                    }
                }
                channelHealth?.recordSuccess(outcome.backend, outcome.channel);
                // 上游可能回显密钥：正文、来源与查询一律在进入模型上下文前脱敏。
                // 模型正文保留内核允许的 800 字摘要，details.sources 保持紧凑的 200 字预览。
                const safeQuery = redactSecrets(query, secrets);
                const fullSources = outcome.sources.map((source) => ({
                    url: redactSecrets(source.url, secrets),
                    ...(source.title === undefined ? {} : { title: redactSecrets(source.title, secrets) }),
                    ...(source.snippet === undefined ? {} : { snippet: redactSecrets(source.snippet, secrets) }),
                    ...(source.publishedAt === undefined ? {} : { publishedAt: redactSecrets(source.publishedAt, secrets) }),
                })).slice(0, numResults);
                const sources = fullSources.map((source) => ({
                    ...source,
                    ...(source.snippet === undefined ? {} : { snippet: safeSlice(source.snippet, 200) }),
                }));
                const text = redactSecrets(outcome.text, secrets);
                const truncated = text.length > MAX_TEXT_CHARS;
                let rendered = renderOutcome(safeQuery, { backend: outcome.backend, text, sources: fullSources }, MAX_TEXT_CHARS, outcome.spillPath);
                // 非 Exa 后端按 800 字摘要重绘后可能短于 MAX_TEXT_CHARS，但原始全文已落盘：
                // 仍需向模型明示完整正文路径，避免 details.fullTextPath 与可见正文脱节。
                if (outcome.spillPath !== undefined && !rendered.includes(outcome.spillPath)) {
                    rendered += `\n\n[full text: ${outcome.spillPath}]`;
                }
                // 汇总同样限长：单条已裁剪，多条累加仍可能撑大会话。
                const fallbackReason = outcome.failures.length > 0
                    ? clipDiagnostic(outcome.failures.map((failure) => `${failure.label}[${failure.kind}]: ${failure.message}`).join(" | "), MAX_FAILURE_SUMMARY_CHARS)
                    : undefined;
                const quotaWarning = outcome.warnings.length > 0 ? quotaWarningText(outcome.warnings) : undefined;
                return {
                    content: [{ type: "text", text: rendered }],
                    structuredContent: {
                        query: safeQuery,
                        provider: outcome.backend,
                        channel: outcome.channel,
                        accessTier: outcome.accessTier,
                        sourceCount: sources.length,
                        sources,
                        truncated,
                        ...(outcome.spillPath === undefined ? {} : { fullTextPath: outcome.spillPath, fullTextComplete: outcome.spillComplete === true }),
                        ...(quotaWarning === undefined ? {} : { quotaWarning }),
                    },
                    details: {
                        provider: outcome.backend,
                        channel: outcome.channel,
                        accessTier: outcome.accessTier,
                        query: safeQuery,
                        numResults,
                        sourceCount: sources.length,
                        sources,
                        truncated,
                        attemptCount: outcome.attempts,
                        quotaPersistence: outcome.quotaPersistence,
                        ...(quotaWarning === undefined ? {} : { quotaWarning }),
                        ...(fallbackReason === undefined ? {} : { fallbackReason }),
                        ...(outcome.spillPath === undefined ? {} : { fullTextPath: outcome.spillPath, fullTextComplete: outcome.spillComplete === true }),
                        ...(outcome.spillFailed === true ? { fullTextWarning: "正文已截断，完整正文落盘失败。" } : {}),
                    },
                };
            }
            catch (error) {
                // Pi 的工具契约要求取消时抛 DOMException(AbortError)，而不是普通 Error。
                if (signal?.aborted === true)
                    throw createAbortError();
                if (error instanceof Error && error.code === "ABORTED")
                    throw createAbortError();
                // 兼容旧式通道健康状态：注入时按结构化失败明细双写，供既有观察面与菜单读取。
                if (channelHealth !== undefined) {
                    const failures = error.failures ?? [];
                    for (const failure of failures) {
                        const reason = failure.kind === "rate_limited" ? "rate_limited" : failure.kind === "quota_exhausted" ? "quota_exhausted" : undefined;
                        if (reason === undefined)
                            continue;
                        const keyed = failure.label.endsWith("(key)");
                        const backend = failure.label.replace(/\(key\)$/u, "");
                        const retryAfterMs = failure.retryAfterMs;
                        channelHealth.recordFailure(backend, keyed ? "key" : "free", reason, {
                            ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
                            // Retry-After 优先于固定冷却：有明确恢复时间时不套用覆盖值。
                            ...(retryAfterMs !== undefined || routing.cooldownOverrideMs === undefined ? {} : { cooldownMs: routing.cooldownOverrideMs }),
                        });
                    }
                }
                // 未授权计费时明确告知：可能计费的通道没有被尝试过。
                if (routing.allowBillable !== true && error instanceof Error && !String(error.message).includes("未获授权")) {
                    // 指出具体开关，用户才能知道该改哪一个环境变量。
                    error.message = `${error.message} | 可能计费通道未获授权，未尝试（PI_WEB_SEARCH_ALLOW_BILLABLE=false）`;
                }
                throw error;
            }
            finally {
                await engine.dispose();
            }
        },
    });
}
export { getProviderMetadata };
