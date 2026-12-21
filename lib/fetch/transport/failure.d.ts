/**
 * 传输层失败分类。
 *
 * Node 与 undici 把网络故障的类别藏在错误码里；直接向模型报告“网络错误”会丢掉
 * DNS、证书、连接重置等可操作信息。这里按官方 dsh-web-fetch-http 的公开错误码
 * 做保守映射：只有明确的系统错误码才细分，未知、混合或跨类别的错误仍归为
 * network_error。分类只改变错误码与消息，不改变重试、超时或安全策略。
 */
import type { FetchErrorKind } from "../errors.js";
/** 一次传输失败的分类结果。 */
export interface TransportFailure {
    readonly kind: FetchErrorKind;
    readonly message: string;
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
export declare function classifyTransportFailure(error: unknown): TransportFailure;
