/** 抓取提取的回归用例：类型判定、HTML 嗅探、实体控制符、标题限长与模式语义。 */
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const extract = await jiti.import(fileURLToPath(new URL("../../src/fetch/extract/index.ts", import.meta.url)));

test("text/xml、text/csv 等 text/* 类型按纯文本处理", () => {
  assert.equal(extract.extractContent("<root><item>v</item></root>", "text/xml", "auto", 1000).markdown, "<root><item>v</item></root>");
  assert.equal(extract.extractContent("a,b\n1,2", "text/csv; charset=utf-8", "auto", 1000).markdown, "a,b\n1,2");
  assert.equal(extract.extractContent("body{}", "text/css", "auto", 1000).markdown, "body{}");
});

test("没有内容类型时，注释或 BOM 开头的页面仍按 HTML 提取", () => {
  assert.equal(extract.extractContent("<!-- build --><section><p>正文</p></section>", "", "auto", 1000).markdown, "正文");
  assert.equal(extract.extractContent("\uFEFF  <html><body><p>带 BOM</p></body></html>", "", "auto", 1000).markdown, "带 BOM");
});

test("数字实体里的控制符与孤立代理项不进入正文", () => {
  const markdown = extract.extractContent("<p>&#xD800;x&#0;y&#9;z</p>", "text/html", "text", 1000).markdown;
  assert.equal(markdown, "xy z");
  assert.equal(markdown.includes("\uD800"), false);
  assert.equal(markdown.includes("\u0000"), false);
});

test("标题压平换行并限长，避免整页 og:title 进入 details", () => {
  assert.equal(extract.extractTitle("<title>a\n  b</title>"), "a b");
  assert.equal((extract.extractTitle(`<title>${"长".repeat(400)}</title>`) ?? "").length, 300);
});

test("article 只做容器精提取，text 去标签；三种模式都可用", () => {
  const page = "<html><body><article><h1>标题</h1><p>正文段落</p></article></body></html>";
  for (const mode of ["auto", "article", "text"]) {
    assert.match(extract.extractContent(page, "text/html", mode, 1000).markdown, /正文段落/u, `${mode} 应提取到正文`);
  }
  assert.doesNotMatch(extract.extractContent(page, "text/html", "text", 1000).markdown, /<p>/u);
});
