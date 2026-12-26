/** 安全的有界 HTTP 传输：逐跳校验目标，并在请求全程共享绝对截止时间。 */
import { request } from "node:https";
import { request as httpRequest } from "node:http";
import { isIP } from "node:net";
import { pipeline, Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { FetchError } from "../errors.js";
import { createFetchDeadline } from "./deadline.js";
import { classifyTransportFailure } from "./failure.js";
import { isTlsDowngrade, resolveFetchTarget } from "./url-policy.js";
import { readResponseTextLimited } from "./response-body.js";
import { parseRetryAfterHeader } from "../../shared/retry-after.js";
/** 只发送固定请求头，不转发调用方任何头。 */
export function buildHeaders(url) {
    return {
        accept: "text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.5",
        "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
        "accept-encoding": "gzip, deflate, br",
        // 与搜索内核共用一个标识：合并后不应再对外宣称旧包名与旧版本。
        "user-agent": "dsh-web-search/0.11.29",
        host: url.host,
    };
}
/** 只接受真正的 Location 头；相对地址按当前 URL 解析。 */
function redirectLocation(url, headers) {
    const header = headers.location;
    const location = Array.isArray(header) ? header[0] : header;
    if (location === undefined)
        return undefined;
    try {
        return new URL(location, url).toString();
    }
    catch {
        return undefined;
    }
}
function signalError(signal) {
    const reason = signal.reason;
    return reason instanceof Error ? reason : new FetchError("操作已取消", "aborted");
}
/**
 * 计算 TLS SNI 的 servername。
 *
 * RFC 6066 禁止把 IP 字面量（IPv4 或带方括号的 IPv6）作为 SNI 发送，
 * Node 24 会发出 DEP0123 警告；只有真实域名才传 servername。
 */
export function tlsServername(hostname) {
    const bare = hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
    if (bare.length === 0 || isIP(bare) !== 0)
        return undefined;
    return bare;
}
/** 展开单个已校验目标的候选建连地址（用于双栈 IPv6 不可达时回退到公网 IPv4）。 */
function candidateTargets(target) {
    if (target.addresses === undefined || target.addresses.length <= 1)
        return [target];
    return target.addresses.map((entry) => ({
        url: target.url,
        address: entry.address,
        family: entry.family,
    }));
}
/** 依次尝试已校验的公网候选地址，仅在尚未收到响应前的建连错误时回退到下一地址。 */
async function connectWithFallback(target, headers, signal, checkDeadline) {
    const candidates = candidateTargets(target);
    let lastError;
    for (let index = 0; index < candidates.length; index++) {
        checkDeadline();
        try {
            return await requestOnce(candidates[index], headers, signal);
        }
        catch (error) {
            checkDeadline();
            lastError = error;
            if (signal.aborted || index === candidates.length - 1)
                throw error;
        }
    }
    throw lastError;
}
/** 单次请求；lookup 始终绑定到已校验 IP，abort listener 保留至正文清理结束。 */
function requestOnce(target, headers, signal) {
    if (signal.aborted)
        return Promise.reject(signalError(signal));
    const isTls = target.url.protocol === "https:";
    const impl = isTls ? request : httpRequest;
    return new Promise((resolve, reject) => {
        let settled = false;
        let raw;
        let detached = false;
        let req;
        // abort 监听器在 controller.abort() 的调用栈里同步执行；此时请求或响应
        // 可能已结束/已销毁，destroy() 会同步抛出 AbortError。那个异常不属于
        // 本次读取的业务错误，也不能冒泡到调用方（宿主会当成致命未捕获异常）。
        const destroyQuietly = (target) => {
            if (target === undefined)
                return;
            try {
                target.destroy(signalError(signal));
            }
            catch {
                // 取消路径上的销毁失败不影响对外分类。
            }
        };
        const onAbort = () => { destroyQuietly(req); };
        const onRawError = () => undefined;
        const cleanup = () => {
            if (detached)
                return;
            detached = true;
            signal.removeEventListener("abort", onAbort);
            // 中止后 socket 的错误可能晚于本次清理到达；移除业务监听后必须
            // 留一个消费器，否则 EventEmitter 会把该错误抛成未捕获异常。
            req?.removeListener("error", onRequestError);
            raw?.removeListener("error", onRawError);
            req?.on("error", () => undefined);
            raw?.on("error", () => undefined);
        };
        const onRequestError = (error) => {
            if (!settled) {
                settled = true;
                cleanup();
                reject(error);
            }
            else if (raw !== undefined && !raw.destroyed) {
                raw.destroy(error);
            }
        };
        try {
            req = impl({
                protocol: target.url.protocol,
                hostname: target.address,
                port: target.url.port.length > 0 ? Number(target.url.port) : isTls ? 443 : 80,
                path: `${target.url.pathname}${target.url.search}`,
                method: "GET",
                headers,
                // 连接只使用已校验 IP，不让 HTTP 客户端重新解析主机名。
                lookup: (_hostname, _options, callback) => callback(null, target.address, target.family),
                ...(() => {
                    if (!isTls)
                        return {};
                    const servername = tlsServername(target.url.hostname);
                    return servername === undefined ? {} : { servername };
                })(),
            }, (response) => {
                if (settled) {
                    response.destroy();
                    return;
                }
                settled = true;
                raw = response;
                raw.on("error", onRawError);
                resolve({
                    status: response.statusCode ?? 0,
                    headers: response.headers,
                    raw: response,
                    cleanup,
                });
            });
            req.on("error", onRequestError);
            signal.addEventListener("abort", onAbort, { once: true });
            if (signal.aborted)
                onAbort();
            else
                req.end();
        }
        catch (error) {
            if (req !== undefined)
                cleanup();
            if (!settled) {
                settled = true;
                reject(error);
            }
        }
    });
}
/** 解压流通过 pipeline 关联源与变换流，确保任一端错误都会销毁另一端。 */
function decodeBody(raw) {
    const encoding = (raw.headers["content-encoding"] ?? "").toString().trim().toLowerCase();
    if (encoding.length === 0 || encoding === "identity")
        return raw;
    let decoder;
    if (encoding === "gzip" || encoding === "x-gzip")
        decoder = createGunzip();
    else if (encoding === "deflate")
        decoder = createInflate();
    else if (encoding === "br")
        decoder = createBrotliDecompress();
    else
        throw new FetchError("目标使用了不支持的内容编码", "unsupported_content");
    pipeline(raw, decoder, (error) => {
        // pipeline 会销毁两端；回调负责消费退出错误，不让它成为未处理事件。
        if (error !== undefined && error !== null && !decoder.destroyed)
            decoder.destroy(error);
    });
    // 解压流被取消后也保留一个错误消费器：取消竞速可能先结束读取，
    // 此时 pipeline 的拆毁错误不应再抛成未捕获异常。
    decoder.on("error", () => undefined);
    return decoder;
}
/** 把 Node 响应流转成 Fetch Response；解压后的长度不再沿用原始长度头。 */
function toWebResponse(raw, status) {
    const headers = new Headers();
    for (const [name, value] of Object.entries(raw.headers)) {
        const lower = name.toLowerCase();
        if (lower === "content-encoding" || lower === "content-length")
            continue;
        if (typeof value === "string")
            headers.set(name, value);
        else if (Array.isArray(value))
            headers.set(name, value.join(", "));
    }
    return new Response(Readable.toWeb(decodeBody(raw)), { status, headers });
}
function isRedirectStatus(status) {
    return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}
/** 带逐跳目标校验与单一绝对截止时间的完整抓取。 */
export async function httpFetch(input) {
    const deadline = createFetchDeadline(input.timeoutMs, input.signal, input.deadlineMs);
    const resolve = input.resolveTarget ?? resolveFetchTarget;
    const maxRedirects = input.maxRedirects ?? 3;
    if (!Number.isSafeInteger(maxRedirects) || maxRedirects < 0) {
        deadline.dispose();
        throw new FetchError("重定向次数配置无效", "blocked_url");
    }
    let current = input.target;
    let redirectCount = 0;
    let url = current.url;
    try {
        for (;;) {
            deadline.check();
            const controller = new AbortController();
            const relayAbort = () => {
                if (!controller.signal.aborted)
                    controller.abort(deadline.signal.reason);
            };
            deadline.signal.addEventListener("abort", relayAbort, { once: true });
            let handle;
            let succeeded = false;
            try {
                if (deadline.signal.aborted)
                    relayAbort();
                handle = await deadline.run(() => connectWithFallback(current, buildHeaders(url), controller.signal, deadline.check));
                deadline.check();
                const { status, headers, raw } = handle;
                if (isRedirectStatus(status)) {
                    const location = redirectLocation(url, headers);
                    raw.destroy();
                    if (location === undefined || redirectCount >= maxRedirects) {
                        throw new FetchError("重定向不可用或次数超限", "blocked_url");
                    }
                    current = await deadline.run(() => resolve(location, deadline.signal));
                    // 拒绝 https → http 的降级跳转：后续内容会走明文，可被中间人改写。
                    if (isTlsDowngrade(url, current.url)) {
                        throw new FetchError("拒绝从 https 降级到 http 的重定向", "blocked_url");
                    }
                    url = current.url;
                    redirectCount += 1;
                    continue;
                }
                // 错误状态也要带上**最终**地址：重定向后报错时，报告初始地址会误导调用方。
                const where = { statusCode: status, finalUrl: url.toString() };
                if (status === 401 || status === 403)
                    throw new FetchError("目标要求认证", "http_error", where);
                if (status === 404)
                    throw new FetchError("目标不存在", "http_error", where);
                if (status === 429) {
                    throw new FetchError("目标限流", "http_error", { ...where, retryAfterMs: retryAfterHeader(headers["retry-after"]) });
                }
                if (status >= 500)
                    throw new FetchError("目标服务端错误", "http_error", where);
                if (status !== 200)
                    throw new FetchError("目标返回了不受支持的状态", "http_error", where);
                const response = toWebResponse(raw, status);
                const body = await deadline.run(() => readResponseTextLimited(response, input.maxResponseBytes, controller));
                if (body.length === 0)
                    throw new FetchError("目标没有返回正文", "extraction_failed");
                succeeded = true;
                return {
                    status,
                    headers: Object.fromEntries(Object.entries(raw.headers).filter(([, value]) => typeof value === "string")),
                    body,
                    finalUrl: url,
                    redirectCount,
                };
            }
            finally {
                deadline.signal.removeEventListener("abort", relayAbort);
                if (handle !== undefined) {
                    handle.cleanup();
                    if (!succeeded && !handle.raw.destroyed)
                        handle.raw.destroy();
                }
            }
        }
    }
    catch (error) {
        try {
            deadline.check();
        }
        catch (deadlineError) {
            throw deadlineError;
        }
        if (error instanceof FetchError)
            throw error;
        // 目标解析的安全分类不得降级成普通网络错误。
        // 只透传目标解析的两种分类。其它库里带 `kind` 的错误（例如搜索内核的
        // rate_limited）若原样拼进 WEB_FETCH_*，会造出契约之外的错误码。
        const kind = error?.kind;
        if (kind === "blocked_url" || kind === "invalid_url")
            throw new FetchError("目标不可达", kind);
        const failure = classifyTransportFailure(error);
        throw new FetchError(failure.message, failure.kind);
    }
    finally {
        deadline.dispose();
    }
}
/** 解析 Retry-After 的秒与 HTTP 日期两种形式。 */
/** 抓取只把 Retry-After 用于诊断，因此沿用共享解析且不钳制上限。 */
function retryAfterHeader(value) {
    return parseRetryAfterHeader(value);
}
