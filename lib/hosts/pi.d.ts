import { type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { type SecretStore } from "../auth/credentials.js";
import type { ChannelHealth } from "../search/channel-health.js";
import type { ProviderId } from "../search/contracts.js";
import { createQuotaManager } from "../quota/core.js";
import { getProviderMetadata } from "../search/registry.js";
import type { SearchSource as WebSource } from "../search/contracts.js";
export type { WebSource };
/**
 * 模型可以显式指定的通道。
 *
 * 只列出此刻真的能用的通道：匿名通道永远可用；SearXNG 需要自建地址；
 * 没有匿名能力的（SerpApi）需要密钥。未配置的通道不进入 enum——既省 schema
 * token，也避免模型「指定了一个根本不存在的通道」时把失败归咎于搜索本身。
 *
 * 取值在注册时确定，之后改动密钥需要 /reload 或重启会话。
 *
 * @param env - 读取配置的环境；默认进程环境，便于测试注入。
 * @returns 可指定通道 id，顺序与 PROVIDER_IDS 一致。
 */
export declare function selectableProviders(env?: Readonly<Record<string, string | undefined>>): ProviderId[];
/** Pi 端的默认状态目录：`$PI_AGENT_DIR/config/web-search`。 */
export declare function piStateDirectory(): string;
/** 扩展的可注入选项（测试用）。 */
export interface WebSearchOptions {
    /** 系统密钥库；默认按平台选择（macOS Keychain / Linux secret-tool）。测试注入 fake，不触碰真实密钥库。 */
    credentialStore?: SecretStore;
    /** 可注入的旧式通道冷却状态；仅显式注入时与额度管理器双写兼容状态。 */
    channelHealth?: ChannelHealth;
    /** 可注入额度管理器；默认无注入的生产实例使用 Pi 私有配置目录持久化。 */
    quotaManager?: ReturnType<typeof createQuotaManager>;
    /** 与注入的旧式冷却状态共享测试时钟；不注入时使用真实时间。 */
    quotaClock?: () => number;
}
/** 注册 `web_search` 工具与 `/web-search-auth` 命令。 */
export default function piWebSearch(pi: ExtensionAPI, options?: WebSearchOptions): void;
export { getProviderMetadata };
