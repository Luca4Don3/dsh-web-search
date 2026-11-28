/** 徽章与版本必须同步：发版后忘了改徽章会让插件页显示旧版本。 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const pkg = JSON.parse(await readFile(new URL("package.json", root), "utf8"));

for (const file of ["locale/detail.zh.md", "locale/detail.en.md", "README.md"]) {
	test(`${file} 的版本徽章与 package.json 一致`, async () => {
		const text = await readFile(new URL(file, root), "utf8");
		assert.match(text, new RegExp("badge/version-" + pkg.version.replaceAll(".", "\\.") + "-blue", "u"), "版本徽章过期，请运行 node scripts/sync-badges.mjs");
	});
}

test("插件页只用静态徽章，不依赖 GitHub 动态接口", async () => {
	for (const file of ["locale/detail.zh.md", "locale/detail.en.md"]) {
		const text = await readFile(new URL(file, root), "utf8");
		// 动态徽章在受限网络或未登录环境里会渲染成 repo not found，插件页不采用。
		assert.ok(!text.includes("img.shields.io/github"), `${file} 含有动态徽章`);
		assert.ok(!text.includes("badge.svg"), `${file} 含有 GitHub 原生 CI 徽章`);
	}
});
