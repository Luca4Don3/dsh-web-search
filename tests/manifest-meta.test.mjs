/** 插件元数据：许可、市场标识（图标/本地化标题）与发布收录。 */
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const pkg = JSON.parse(await readFile(new URL("package.json", root), "utf8"));

test("许可证为 MITNC-1.1，且 LICENSE 文件与声明一致", async () => {
	assert.equal(pkg.license, "LicenseRef-MITNC-1.1");
	const license = await readFile(new URL("LICENSE", root), "utf8");
	assert.match(license, /^MIT \+ No Capture License \(MITNC-1\.1\)\nSPDX-License-Identifier: LicenseRef-MITNC-1\.1\nSource-Available License \(Not OSI Open Source\)\n/u);
	assert.match(license, /Copyright \(c\) 2026 Luca4Don3/u);
	assert.match(license, /2\. NO CAPTURE EXCLUSION AND RESERVATION OF RIGHTS\./u);
});

test("市场标识：包根 icon 存在且在被 files 收录的目录内", async () => {
	assert.equal(pkg.icon, "./assets/icon.svg");
	const iconStat = await stat(new URL("assets/icon.svg", root));
	assert.ok(iconStat.isFile(), "icon 必须是文件");
	assert.ok(iconStat.size <= 256 * 1024, "icon 不得超过 256 KiB");
	const icon = await readFile(new URL("assets/icon.svg", root), "utf8");
	assert.match(icon, /<svg[^>]*xmlns=/u, "icon 必须是 SVG");
	assert.ok(pkg.files.includes("assets"), "files 必须收录 assets");
});

test("本地化标题与描述可从 locale 读取，detail 指向存在的文档", async () => {
	for (const language of ["en", "zh"]) {
		const resource = import.meta.resolve(`${pkg.name}/locale/${language}.json`);
		const meta = JSON.parse(await readFile(new URL(resource), "utf8")).meta;
		assert.equal(typeof meta.title, "string");
		assert.ok(meta.title.length > 0);
		assert.equal(typeof meta.description, "string");
		assert.ok(meta.description.length > 0);
		assert.equal(meta.detail, `locale/detail.${language}.md`);
		const detail = await readFile(new URL(meta.detail, root), "utf8");
		assert.ok(detail.trim().length > 0);
	}
	assert.ok(pkg.files.includes("locale"), "files 必须收录 locale");
});

test("仓库与清单格式字段齐全", () => {
	assert.equal(typeof pkg.repository, "object");
	assert.match(pkg.repository.url, /^git\+https?:\/\//u);
	assert.match(pkg.homepage, /^https?:\/\//u);
	assert.equal(pkg.dsh.manifestVersion, 1);
	assert.equal(pkg.dsh.client.platform, "web");
	assert.equal(pkg.dsh.bundle.patch, "cordis.patch.yml");
});
