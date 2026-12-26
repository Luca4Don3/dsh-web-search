/** engines.dsh 的范围匹配：精确版本 + caret（含 0.x 与预发布规则）。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { compareVersions, parseVersion, satisfies } from "../scripts/semver-range.mjs";

const RANGE = "0.3.0-rc.5 || ^0.3.0-rc.5 || 0.4.0-alpha.1 || ^0.4.0-alpha.2";

test("精确版本只匹配自身", () => {
	assert.equal(satisfies("0.3.0-rc.5", RANGE), true);
	assert.equal(satisfies("0.4.0-alpha.1", RANGE), true);
	assert.equal(satisfies("0.3.0-rc.4", RANGE), false);
});

test("^0.4.0-alpha.2 覆盖后续 RC、正式版与 0.4.x", () => {
	for (const version of ["0.4.0-alpha.2", "0.4.0-alpha.3", "0.4.0-beta.1", "0.4.0-rc.1", "0.4.0-rc.9", "0.4.0", "0.4.1", "0.4.9"]) {
		assert.equal(satisfies(version, RANGE), true, version);
	}
	for (const version of ["0.5.0", "0.4.0-rc.1+build.7"]) {
		// 构建元数据被忽略，所以 0.4.0-rc.1+build.7 仍然匹配。
		assert.equal(satisfies(version, RANGE), version === "0.4.0-rc.1+build.7");
	}
});

test("^0.3.0-rc.5 覆盖 0.3.0 的后续预发布与正式版", () => {
	for (const version of ["0.3.0-rc.5", "0.3.0-rc.6", "0.3.0", "0.3.7"]) assert.equal(satisfies(version, RANGE), true, version);
	assert.equal(satisfies("0.4.0-rc.1", "^0.3.0-rc.5"), false);
	assert.equal(satisfies("0.2.2-rc.5", RANGE), false);
});

test("预发布按宿主 includePrerelease 语义参与匹配", () => {
	assert.equal(satisfies("0.4.1-rc.1", "^0.4.0-alpha.2"), true);
	assert.equal(satisfies("0.4.9-rc.1", "^0.4.0-alpha.2"), true);
	assert.equal(satisfies("0.4.0-rc.1", "^0.4.0"), false);
	assert.equal(satisfies("0.4.1-rc.1", "^0.4.0"), true);
	assert.equal(satisfies("0.4.0", "^0.4.0"), true);
});

test("caret 上界排除下一版本线的预发布", () => {
	assert.equal(satisfies("0.5.0-alpha.1", "^0.4.0-alpha.2"), false);
	assert.equal(satisfies("0.5.0-rc.1", "^0.4.0-alpha.2"), false);
	assert.equal(satisfies("0.5.0", "^0.4.0-alpha.2"), false);
	assert.equal(satisfies("0.4.0-alpha.1", "^0.3.0-rc.5"), false);
});

test("compareVersions 与 parseVersion 保持 SemVer 语义", () => {
	assert.equal(compareVersions("0.4.0-rc.10", "0.4.0-rc.2"), 1);
	assert.equal(compareVersions("0.4.0", "0.4.0-rc.1"), 1);
	assert.deepEqual(parseVersion("0.4.0-rc.1+build.9"), { core: [0, 4, 0], pre: ["rc", "1"] });
});

test("engines.dsh 的每条声明都是受支持的形式", () => {
	const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
	const supported = /^(?:\^)?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u;
	const entries = pkg.engines.dsh.split("||").map((entry) => entry.trim()).filter(Boolean);
	assert.ok(entries.length > 0);
	for (const entry of entries) {
		assert.match(entry, supported, `不支持的声明形式：${entry}`);
		const base = entry.replace(/^\^/u, "");
		assert.equal(satisfies(base, entry), true, `${entry} 应接受自身基线 ${base}`);
	}
});
