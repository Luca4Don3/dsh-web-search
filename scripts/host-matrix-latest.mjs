/** 最新发布通道的宿主矩阵：解析 npm dist-tags、安装隔离宿主、跑契约并检查 engines.dsh 覆盖。 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { satisfies } from "./semver-range.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const cache = join(root, ".temp", "npm-cache");
const declaredRange = pkg.engines.dsh;
const channels = ["latest", "next", "alpha"];
const packages = ["dsh-web", "dsh-tool-web", "dsh-llm", "dsh-system-prompt", "dsh-tools", "dsh-host-webserver"];

/** 所有 npm 调用都显式用项目内缓存目录：沙箱与 CI 里都写不进用户缓存。 */
function npm(args) {
	return execFileSync("npm", [...args, "--cache", cache], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

const resolved = new Map();
for (const channel of channels) {
	const version = npm(["view", `@deepseek-ai/dsh@${channel}`, "version"]);
	if (version) resolved.set(channel, version);
}
assert.ok(resolved.size > 0, "无法解析任何 DSH 发布通道");
console.log(`发布通道：${[...resolved].map(([channel, version]) => `${channel}=${version}`).join(" ")}`);

const versions = [...new Set(resolved.values())];
const modules = [];
for (const version of versions) {
	const directory = join(root, ".temp", "hosts", `latest-${version}`);
	await mkdir(directory, { recursive: true });
	await writeFile(join(directory, "package.json"), JSON.stringify({ name: `host-${version}`, private: true, type: "module" }));
	console.log(`\n=== 安装 ${version} 的隔离宿主 ===`);
	npm([
		"install", "--prefix", directory, "--ignore-scripts", "--no-audit", "--no-fund", "--silent",
		...packages.map((name) => `@deepseek-ai/${name}@${version}`),
	]);
	modules.push(join(directory, "node_modules"));
}

const child = spawnSync(process.execPath, [join(root, "scripts", "test-dsh-hosts.mjs"), ...modules], { stdio: "inherit" });
assert.equal(child.status, 0, "最新发布通道的宿主契约失败，见各版本 test.log");

const uncovered = versions.filter((version) => !satisfies(version, declaredRange));
for (const version of uncovered) {
	console.error(`::error title=engines.dsh 未覆盖::最新发布 ${version} 不被 engines.dsh 的版本范围接受，需要发布适配版本`);
}
assert.deepEqual(uncovered, [], `engines.dsh 未覆盖最新发布：${uncovered.join(", ")}`);
console.log(`\nengines.dsh 已覆盖最新发布：${versions.join(", ")}`);
