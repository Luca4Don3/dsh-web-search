/**
 * GitHub 版本检查：读取公开仓库 main 的最新 commit 与该 commit 的 package.json。
 *
 * 只做只读检查，不读取任何凭据，也不触发安装；实际热更新由 DSH 插件管理器
 * 的 updateBundle 完成，因此本模块不执行 pnpm、不碰 profile 文件。
 */

export const GITHUB_REPOSITORY = "Luca4Don3/dsh-web-search";
export const GITHUB_UPDATE_PACKAGE = "dsh-web-search";

export type GithubUpdateErrorCode = "network" | "rate_limited" | "invalid_response" | "invalid_manifest" | "aborted";

export class GithubUpdateError extends Error {
	constructor(message: string, readonly code: GithubUpdateErrorCode) {
		super(message);
		this.name = "GithubUpdateError";
	}
}

export interface GithubUpdateInfo {
	readonly repository: string;
	readonly packageName: string;
	readonly version: string;
	readonly commit: string;
	readonly spec: string;
	readonly commitUrl: string;
	readonly publishedAt?: string;
	readonly commitMessage?: string;
	readonly checkedAt: string;
}

export interface GithubUpdateOptions {
	readonly fetch?: typeof globalThis.fetch;
	readonly repository?: string;
	readonly packageName?: string;
	readonly now?: () => number;
	readonly timeoutMs?: number;
	readonly cacheTtlMs?: number;
	/** 宿主插件生命周期信号（如 Cordis 4.3+ 的 `ctx.fiber.signal`）：卸载时立即中止在途检查。 */
	readonly signal?: AbortSignal;
}

export interface GithubUpdateChecker {
	check(options?: { readonly force?: boolean; readonly signal?: AbortSignal }): Promise<GithubUpdateInfo>;
}

const GITHUB_API = "https://api.github.com/repos";
const DEFAULT_TIMEOUT_MS = 12_000;
const DEFAULT_CACHE_TTL_MS = 5 * 60_000;
const VERSION_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u;
const COMMIT_RE = /^[0-9a-f]{40}$/iu;
const HEADERS = {
	accept: "application/vnd.github+json",
	"x-github-api-version": "2022-11-28",
	"user-agent": "dsh-web-search-update-check",
};

/** 提取提交首行作为简短更新摘要，避免多行正文撑开页面。 */
function commitSummary(raw: unknown): string | undefined {
	if (typeof raw !== "string") return undefined;
	const firstLine = raw.split(/\r?\n/u).map((line) => line.trim()).find((line) => line.length > 0);
	if (firstLine === undefined) return undefined;
	const normalized = firstLine.replace(/\s+/gu, " ");
	return normalized.length > 120 ? `${normalized.slice(0, 119)}…` : normalized;
}

/** 创建带短 TTL 缓存的 GitHub 更新检查器。 */
export function createGithubUpdateChecker(options: GithubUpdateOptions = {}): GithubUpdateChecker {
	const repository = options.repository ?? GITHUB_REPOSITORY;
	const packageName = options.packageName ?? GITHUB_UPDATE_PACKAGE;
	const fetchImpl = options.fetch ?? globalThis.fetch;
	const now = options.now ?? Date.now;
	const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	const cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
	const lifecycleSignal = options.signal;
	let cached: GithubUpdateInfo | undefined;
	let cachedAt = Number.NEGATIVE_INFINITY;
	let inflight: Promise<GithubUpdateInfo> | undefined;

	function abortedError(): GithubUpdateError {
		return new GithubUpdateError("GitHub 检查已取消", "aborted");
	}
	const isAborted = (signal?: AbortSignal): boolean => signal?.aborted === true;

	async function requestJson(url: string): Promise<unknown> {
		if (isAborted(lifecycleSignal)) throw abortedError();
		if (typeof fetchImpl !== "function") throw new GithubUpdateError("当前宿主没有可用的 fetch", "network");
		const controller = new AbortController();
		let timedOut = false;
		const onLifecycleAbort = (): void => controller.abort();
		lifecycleSignal?.addEventListener("abort", onLifecycleAbort, { once: true });
		const timer = setTimeout(() => {
			timedOut = true;
			controller.abort();
		}, timeoutMs);
		try {
			const response = await fetchImpl(url, { headers: HEADERS, signal: controller.signal });
			if (response.status === 403 || response.status === 429) throw new GithubUpdateError("GitHub API 限流，请稍后再试", "rate_limited");
			if (!response.ok) throw new GithubUpdateError(`GitHub 返回 HTTP ${response.status}`, "network");
			return await response.json();
		} catch (error) {
			if (error instanceof GithubUpdateError) throw error;
			if (isAborted(lifecycleSignal)) throw abortedError();
			const message = timedOut || (error instanceof Error && error.name === "AbortError") ? "GitHub 检查超时" : "无法连接 GitHub";
			throw new GithubUpdateError(message, "network");
		} finally {
			clearTimeout(timer);
			lifecycleSignal?.removeEventListener("abort", onLifecycleAbort);
		}
	}

	async function refresh(): Promise<GithubUpdateInfo> {
		const commit = await requestJson(`${GITHUB_API}/${repository}/commits/main`) as {
			sha?: unknown;
			html_url?: unknown;
			commit?: { message?: unknown; committer?: { date?: unknown } };
		};
		const sha = typeof commit.sha === "string" && COMMIT_RE.test(commit.sha) ? commit.sha.toLowerCase() : undefined;
		if (sha === undefined) throw new GithubUpdateError("GitHub commit 响应格式无效", "invalid_response");
		const contents = await requestJson(`${GITHUB_API}/${repository}/contents/package.json?ref=${encodeURIComponent(sha)}`) as {
			content?: unknown;
			encoding?: unknown;
		};
		if (contents.encoding !== "base64" || typeof contents.content !== "string") {
			throw new GithubUpdateError("GitHub package.json 响应格式无效", "invalid_response");
		}
		let manifest: unknown;
		try {
			manifest = JSON.parse(Buffer.from(contents.content, "base64").toString("utf8"));
		} catch {
			throw new GithubUpdateError("GitHub package.json 不是合法 JSON", "invalid_manifest");
		}
		if (typeof manifest !== "object" || manifest === null) throw new GithubUpdateError("GitHub package.json 不是对象", "invalid_manifest");
		const record = manifest as { name?: unknown; version?: unknown };
		if (record.name !== packageName) throw new GithubUpdateError(`GitHub 包名不匹配：${String(record.name)}`, "invalid_manifest");
		const version = typeof record.version === "string" && VERSION_RE.test(record.version) ? record.version : undefined;
		if (version === undefined) throw new GithubUpdateError("GitHub package.json 版本无效", "invalid_manifest");
		const commitUrl = typeof commit.html_url === "string" ? commit.html_url : `https://github.com/${repository}/commit/${sha}`;
		const publishedAt = typeof commit.commit?.committer?.date === "string" ? commit.commit.committer.date : undefined;
		const commitMessage = commitSummary(commit.commit?.message);
		return {
			repository,
			packageName,
			version,
			commit: sha,
			spec: `github:${repository}#${sha}`,
			commitUrl,
			...(publishedAt === undefined ? {} : { publishedAt }),
			...(commitMessage === undefined ? {} : { commitMessage }),
			checkedAt: new Date(now()).toISOString(),
		};
	}

	return {
		async check(request: { readonly force?: boolean; readonly signal?: AbortSignal } = {}): Promise<GithubUpdateInfo> {
			if (lifecycleSignal?.aborted === true || request.signal?.aborted === true) throw abortedError();
			if (request.force !== true && cached !== undefined && cacheTtlMs > 0 && now() - cachedAt < cacheTtlMs) return cached;
			let pending = inflight;
			if (pending === undefined) {
				pending = refresh().then((info) => {
					cached = info;
					cachedAt = now();
					return info;
				});
				inflight = pending;
				void pending.finally(() => {
					if (inflight === pending) inflight = undefined;
				}).catch(() => undefined);
			}
			const callerSignal = request.signal;
			if (callerSignal === undefined) return await pending;
			return await new Promise<GithubUpdateInfo>((resolve, reject) => {
				const onAbort = (): void => reject(abortedError());
				callerSignal.addEventListener("abort", onAbort, { once: true });
				pending.then(
					(value) => {
						callerSignal.removeEventListener("abort", onAbort);
						resolve(value);
					},
					(error) => {
						callerSignal.removeEventListener("abort", onAbort);
						reject(error);
					},
				);
			});
		},
	};
}
