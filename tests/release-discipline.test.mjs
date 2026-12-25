/** 发布纪律检查的纯函数：发布包匹配、SemVer 比较与结论。 */
import assert from "node:assert/strict";
import test from "node:test";
import { compareVersions, evaluate, isPublished, publishedEntries } from "../scripts/check-release-discipline.mjs";

const entries = ["lib", "src", "client", "pi.ts", "cordis.patch.yml", "README.md", "LICENSE", "NOTICE.md", "assets", "locale"];

test("发布包目录按前缀匹配，仓库内文件不算发布内容", () => {
	assert.equal(isPublished("lib/hosts/dsh.js", entries), true);
	assert.equal(isPublished("src/search/engine.ts", entries), true);
	assert.equal(isPublished("README.md", entries), true);
	assert.equal(isPublished("tests/client-bundle.test.mjs", entries), false);
	assert.equal(isPublished(".github/workflows/ci.yml", entries), false);
	assert.equal(isPublished("AGENTS.md", entries), false);
	assert.deepEqual(publishedEntries({ files: ["./lib", "README.md", "assets/"] }), ["lib", "README.md", "assets"]);
});

test("SemVer 预发布按数值段比较", () => {
	assert.equal(compareVersions("0.11.27", "0.11.26"), 1);
	assert.equal(compareVersions("0.11.26", "0.11.26"), 0);
	assert.equal(compareVersions("0.11.24-rc.10", "0.11.24-rc.2"), 1);
	assert.equal(compareVersions("0.11.24", "0.11.24-rc.1"), 1);
});

test("发布包文件变化但版本未提升时失败", () => {
	const result = evaluate({ changedFiles: ["src/search/engine.ts", "README.md"], baseVersion: "0.11.26", headVersion: "0.11.26", entries });
	assert.equal(result.ok, false);
	assert.equal(result.reason, "missing-version-bump");
	assert.deepEqual(result.published, ["README.md", "src/search/engine.ts"]);
});

test("版本提升时通过，版本下降时失败", () => {
	const bumped = evaluate({ changedFiles: ["lib/index.js"], baseVersion: "0.11.26", headVersion: "0.11.27", entries });
	assert.equal(bumped.ok, true);
	assert.equal(bumped.reason, "version-bumped");
	const downgraded = evaluate({ changedFiles: ["lib/index.js"], baseVersion: "0.11.27", headVersion: "0.11.26", entries });
	assert.equal(downgraded.ok, false);
	assert.equal(downgraded.reason, "version-not-increased");
});

test("只改测试、CI 与仓库内文档时不要求升版本", () => {
	const result = evaluate({ changedFiles: ["tests/x.test.mjs", ".github/workflows/release-discipline.yml", "AGENTS.md", "scripts/check-release-discipline.mjs"], baseVersion: "0.11.27", headVersion: "0.11.27", entries });
	assert.equal(result.ok, true);
	assert.equal(result.reason, "no-published-change");
	assert.deepEqual(result.published, []);
});
