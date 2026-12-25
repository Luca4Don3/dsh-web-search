/** 发布纪律检查：发布包（package.json#files）内的文件变化时，version 必须同时提升。 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const ZERO_SHA = /^0+$/u;

/** 发布包内的目录或文件条目（去掉 ./ 前缀与尾部斜杠）。 */
export function publishedEntries(manifest) {
	return (manifest.files ?? []).map((entry) => String(entry).replace(/^\.\//u, "").replace(/\/+$/u, ""));
}

/** 目录条目按前缀匹配，文件条目精确匹配。 */
export function isPublished(file, entries) {
	return entries.some((entry) => file === entry || file.startsWith(entry + "/"));
}

/** SemVer 2.0 比较：核心段优先，稳定版高于同号预发布版，预发布段数字按数值比较。 */
export function compareVersions(a, b) {
	const parse = (value) => {
		const withoutBuild = String(value).split("+", 1)[0];
		const dash = withoutBuild.indexOf("-");
		const core = (dash === -1 ? withoutBuild : withoutBuild.slice(0, dash)).split(".").map((part) => Number.parseInt(part, 10) || 0);
		const pre = dash === -1 ? undefined : withoutBuild.slice(dash + 1).split(".");
		return { core, pre };
	};
	const left = parse(a);
	const right = parse(b);
	for (let index = 0; index < Math.max(left.core.length, right.core.length); index += 1) {
		const x = left.core[index] ?? 0;
		const y = right.core[index] ?? 0;
		if (x !== y) return x > y ? 1 : -1;
	}
	if (left.pre === undefined && right.pre === undefined) return 0;
	if (left.pre === undefined) return 1;
	if (right.pre === undefined) return -1;
	for (let index = 0; index < Math.max(left.pre.length, right.pre.length); index += 1) {
		const lp = left.pre[index];
		const rp = right.pre[index];
		if (lp === undefined) return -1;
		if (rp === undefined) return 1;
		if (lp === rp) continue;
		const lNum = /^\d+$/u.test(lp);
		const rNum = /^\d+$/u.test(rp);
		if (lNum && rNum) return Number(lp) > Number(rp) ? 1 : -1;
		if (lNum !== rNum) return lNum ? -1 : 1;
		return lp > rp ? 1 : -1;
	}
	return 0;
}

/** 纯函数评估：返回 { ok, reason, published, baseVersion, headVersion }。 */
export function evaluate({ changedFiles, baseVersion, headVersion, entries }) {
	const published = [...new Set(changedFiles)].filter((file) => isPublished(file, entries)).sort();
	if (baseVersion === undefined) return { ok: true, reason: "no-base-version", published, baseVersion, headVersion };
	if (baseVersion === headVersion) {
		return published.length === 0
			? { ok: true, reason: "no-published-change", published, baseVersion, headVersion }
			: { ok: false, reason: "missing-version-bump", published, baseVersion, headVersion };
	}
	if (compareVersions(headVersion, baseVersion) <= 0) return { ok: false, reason: "version-not-increased", published, baseVersion, headVersion };
	return { ok: true, reason: "version-bumped", published, baseVersion, headVersion };
}

function gitRoot() {
	return execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
}

function git(args, root) {
	return execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
}

function resolveBase(candidate, root) {
	for (const ref of [candidate, "HEAD~1"]) {
		if (ref === undefined || ref === "" || ZERO_SHA.test(ref)) continue;
		try {
			return git(["rev-parse", "--verify", `${ref}^{commit}`], root);
		} catch {
			// 下一个候选。
		}
	}
	return undefined;
}

function main() {
	// 版本与 diff 必须来自同一个仓库（cwd 所在），否则在临时仓库里会读错清单。
	const root = gitRoot();
	const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
	const entries = publishedEntries(manifest);
	const base = resolveBase(process.argv[2], root);
	if (base === undefined) {
		console.log("release-discipline: 无法确定比较基线，跳过检查");
		return;
	}
	let baseVersion;
	try {
		baseVersion = JSON.parse(git(["show", `${base}:package.json`], root)).version;
	} catch {
		console.log("release-discipline: 基线缺少 package.json，跳过检查");
		return;
	}
	const changedFiles = git(["diff", "--name-only", "--no-renames", base, "HEAD"], root).split("\n").filter(Boolean);
	const result = evaluate({ changedFiles, baseVersion, headVersion: manifest.version, entries });
	console.log(`release-discipline: ${base.slice(0, 7)}..HEAD，发布包内变更 ${result.published.length} 个，版本 ${String(baseVersion)} -> ${String(manifest.version)}（${result.reason}）`);
	if (result.ok) return;
	const list = result.published.map((file) => `  - ${file}`).join("\n");
	const detail = result.reason === "missing-version-bump"
		? `发布包内容有变化，但 package.json 的 version 仍是 ${String(manifest.version)}；请按 AGENTS.md 的「版本与升级纪律」提升版本（package.json、锁文件、UA、lib 产物与徽章）。`
		: `版本号没有提升：${String(baseVersion)} -> ${String(manifest.version)}。`;
	console.error(`::error title=发布纪律::${detail}`);
	console.error(`变更的发布包文件：\n${list}`);
	process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
