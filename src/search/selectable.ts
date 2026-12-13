/* 依据当前配置挑选「模型可显式指定」的通道；不读取凭据，只接受调用方传入的环境。 */
import type { ProviderId } from "./contracts.js";
import { PROVIDERS, PROVIDER_IDS } from "./registry.js";

/**
 * 模型可以显式指定的通道。
 *
 * 只列出此刻真的能用的通道：匿名通道永远可用；SearXNG 需要自建地址；
 * 没有匿名能力的（SerpApi）需要密钥。未配置的通道不进入枚举——既省 schema
 * token，也避免模型「指定了一个根本不存在的通道」时把失败归咎于搜索本身。
 *
 * 环境由调用方传入，本模块不碰 process.env：注册表一层的纯度约束要求如此，
 * 也便于测试直接注入。取值在注册时确定，改密钥后需要重启或 /reload。
 *
 * @param env - 读取配置的环境。
 * @returns 可指定通道 id，顺序与 PROVIDER_IDS 一致。
 */
export function selectableProviders(env: Readonly<Record<string, string | undefined>>): ProviderId[] {
	return PROVIDER_IDS.filter((backend) => {
		if (backend === "searxng") return typeof env.SEARXNG_URL === "string" && env.SEARXNG_URL.trim().length > 0;
		const meta = PROVIDERS[backend];
		if (!meta.supportedTiers.includes("anonymous")) {
			const key = env[meta.envVar];
			return typeof key === "string" && key.trim().length > 0;
		}
		return true;
	});
}
