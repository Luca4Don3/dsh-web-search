/**
 * 读取完整正文并按实际字节数限制大小；失败或超限时不返回部分正文。
 * 字符集从响应 content-type 读取，未声明或声明为空时使用 UTF-8。
 */
export declare function readResponseTextLimited(response: Response, maxBytes: number, controller?: AbortController): Promise<string>;
