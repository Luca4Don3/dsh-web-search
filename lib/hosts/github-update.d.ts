/**
 * GitHub 版本检查：读取公开仓库 main 的最新 commit 与该 commit 的 package.json。
 *
 * 只做只读检查，不读取任何凭据，也不触发安装；实际热更新由 DSH 插件管理器
 * 的 updateBundle 完成，因此本模块不执行 pnpm、不碰 profile 文件。
 */
export declare const GITHUB_REPOSITORY = "Luca4Don3/dsh-web-search";
export declare const GITHUB_UPDATE_PACKAGE = "dsh-web-search";
export type GithubUpdateErrorCode = "network" | "rate_limited" | "invalid_response" | "invalid_manifest" | "aborted";
export declare class GithubUpdateError extends Error {
    readonly code: GithubUpdateErrorCode;
    constructor(message: string, code: GithubUpdateErrorCode);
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
    check(options?: {
        readonly force?: boolean;
        readonly signal?: AbortSignal;
    }): Promise<GithubUpdateInfo>;
}
/** 创建带短 TTL 缓存的 GitHub 更新检查器。 */
export declare function createGithubUpdateChecker(options?: GithubUpdateOptions): GithubUpdateChecker;
