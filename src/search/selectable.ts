/* 依据当前配置挑选「模型可显式指定」的通道；不读取凭据，只接受调用方传入的环境与授权开关。 */
import type { ProviderId } from "./contracts.js";
import { PROVIDERS, PROVIDER_IDS } from "./registry.js";

/**
 * 挑选模型可显式指定的通道。
 *
 * 判据是「此刻真的能走通」，而不是「通道存在」：
 * - 有匿名通道的永远可用；
 * - SearXNG 需要自建地址（SEARXNG_URL）；
 * - 只有计费通道的（SerpApi）需要先授权计费——否则无论有没有密钥都不会被尝试，
 *   列出来只会误导模型。这里不看密钥是否存在：密钥可能在凭据库里，注册阶段
 *   无法同步读取，而 allowBillable 恰好是「能不能用计费通道」的权威判据。
 *
 * 环境与授权均由调用方传入，本模块不碰 process.env。取值在注册时确定，
 * 改动配置后需要重启或 /reload。
 *
 * @param env - 读取配置的环境。
 * @param options - allowBillable 表示计费通道是否已授权。
 * @returns 可指定通道 id，顺序与 PROVIDER_IDS 一致。
 */
export function selectableProviders(
	env: Readonly<Record<string, string | undefined>>,
	options: { readonly allowBillable?: boolean } = {},
): ProviderId[] {
	const billable = options.allowBillable === true;
	return PROVIDER_IDS.filter((backend) => {
		if (backend === "searxng") return typeof env.SEARXNG_URL === "string" && env.SEARXNG_URL.trim().length > 0;
		if (PROVIDERS[backend].supportedTiers.includes("anonymous")) return true;
		return billable;
	});
}
