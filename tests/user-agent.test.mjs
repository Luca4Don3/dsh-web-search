/** 对外 User-Agent 版本串必须与 package.json 一致：搜索与抓取各有一份常量，任一漏改都会被本用例拦住。 */
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const pkg = JSON.parse(await readFile(new URL("package.json", root), "utf8"));

const TARGETS = {
	"src/search/engine.ts": /const USER_AGENT = "dsh-web-search\/([^"]+)"/u,
	"src/fetch/transport/http-client.ts": /"user-agent": "dsh-web-search\/([^"]+)"/u,
	"lib/search/engine.js": /const USER_AGENT = "dsh-web-search\/([^"]+)"/u,
	"lib/fetch/transport/http-client.js": /"user-agent": "dsh-web-search\/([^"]+)"/u,
};

for (const [file, pattern] of Object.entries(TARGETS)) {
	test(`${file} 的 User-Agent 版本与 package.json 一致`, async () => {
		const text = await readFile(new URL(file, root), "utf8");
		const found = text.match(pattern);
		assert.ok(found, `${file} 缺少 User-Agent 常量`);
		assert.equal(found[1], pkg.version, `${file} 的 User-Agent 版本落后于 package.json`);
	});
}
