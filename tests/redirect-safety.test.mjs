/** 重定向安全：URL 长度上限与 https→http 降级拒绝（对齐官方 http 抓取提供方）。 */
import assert from "node:assert/strict";
import test from "node:test";
import { isTlsDowngrade, resolveFetchTarget } from "../lib/fetch/transport/url-policy.js";

test("超过 2048 字符的 URL 被拒绝", async () => {
	await assert.rejects(
		() => resolveFetchTarget("https://example.com/" + "a".repeat(2100)),
		(error) => /2048/u.test(String(error.message)),
	);
});

test("恰好 2048 字符的 URL 不会被长度规则拒绝", async () => {
	const base = "https://example.com/";
	const url = base + "a".repeat(2048 - base.length);
	// 长度合法；后续失败只可能来自解析（离线环境），不是长度规则。
	const error = await resolveFetchTarget(url).then(() => undefined, (reason) => reason);
	if (error !== undefined) assert.doesNotMatch(String(error.message), /2048/u);
});

test("isTlsDowngrade 只认 https → http", () => {
	assert.equal(isTlsDowngrade(new URL("https://a.test/"), new URL("http://a.test/")), true);
	assert.equal(isTlsDowngrade(new URL("http://a.test/"), new URL("https://a.test/")), false);
	assert.equal(isTlsDowngrade(new URL("https://a.test/"), new URL("https://b.test/")), false);
});
