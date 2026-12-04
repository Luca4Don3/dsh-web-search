/** 召回升级：精提取容器选窄时，退回全文模式捞回被漏掉的正文。 */
import assert from "node:assert/strict";
import test from "node:test";
import { extractContent } from "../lib/fetch/extract/index.js";

const page = (body) => `<!doctype html><html><head><title>示例文章</title></head><body>${body}</body></html>`;

test("正文足够长时保持精提取结果，不用全文兜底", () => {
	const long = "<p>" + "这是一段足够长的正文，用来确认精提取不需要兜底。".repeat(20) + "</p>";
	const html = page(`<nav><a href="/a">首页</a><a href="/b">目录</a></nav><article>${long}</article>`);
	const result = extractContent(html, "text/html", "article", 24_000);
	assert.equal(result.title, "示例文章");
	assert.match(result.markdown, /这是一段足够长的正文/u);
	// 没有把导航一起卷进来。
	assert.doesNotMatch(result.markdown, /首页/u);
});

test("精提取几乎取不到正文时，全文模式兜底", () => {
	// 页面没有 article/main 结构，正文散在 div 里：pickContainer 容易选窄。
	const html = page(`<div class="layout"><div class="col">${"<div>分散在 div 里的正文内容，没有语义标签。</div>".repeat(30)}</div></div>`);
	const result = extractContent(html, "text/html", "article", 24_000);
	assert.ok(result.markdown.trim().length >= 200, `兜底后仍然太短：${result.markdown.length}`);
	assert.match(result.markdown, /分散在 div 里的正文内容/u);
});

test("本来就很短的文章不会被换成带噪声的整页文本", () => {
	const html = page("<article><p>很短的一句话。</p></article>");
	const result = extractContent(html, "text/html", "article", 24_000);
	assert.match(result.markdown, /很短的一句话/u);
	// 短文章保持原样：不因为长度不足就强行换成全文。
	assert.ok(result.markdown.trim().length < 200);
});

test("text 模式不经过召回升级，行为不变", () => {
	const html = page("<article><p>正文</p></article>");
	const result = extractContent(html, "text/html", "text", 24_000);
	assert.match(result.markdown, /正文/u);
});
