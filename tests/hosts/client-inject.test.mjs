/** 客户端 `inject` 里的关联服务键名仍是 `.` 形式；0.4 起宿主改用 `:`，只能靠 cordis 的归一化兼容。 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as cordis from "@deepseek-ai/cordis";

const source = await readFile("./client/index.js", "utf8");
const declared = source.match(/exports\.inject\s*=\s*(\[[^\]]*\])/u);
assert.ok(declared, "client/index.js 必须声明 exports.inject");
const inject = [
	...JSON.parse(declared[1].replaceAll("'", '"')),
	...[...source.matchAll(/ctx\.inject\(\s*(\[[^\]]*\])/gu)].flatMap((match) => JSON.parse(match[1].replaceAll("'", '"'))),
];
const associated = [...new Set(inject.filter((name) => name.includes(".")))];
const manifest = JSON.parse(await readFile("./node_modules/@deepseek-ai/dsh-web/package.json", "utf8"));
const [major, minor] = manifest.version.split(".").map(Number);
// 0.2／0.3 线宿主用 `.` 键名；0.4 起改用 `:`，兼容层移除后必须迁移。
const colonEra = major > 0 || minor >= 4;

async function resolves(provided, injected) {
	const ctx = new cordis.Context();
	ctx.provide(provided);
	let applied = false;
	const fiber = await ctx.plugin({ name: "inject-probe", inject: [injected], apply() { applied = true; } });
	await Promise.race([
		fiber.await().then(() => undefined, () => undefined),
		new Promise((resolve) => setTimeout(resolve, 500)),
	]);
	await ctx.fiber.dispose();
	return applied;
}

test("客户端 inject 的关联服务键名仍能被宿主解析", async () => {
	assert.ok(associated.length >= 1, "client inject 必须声明 remote.<命名空间>");
	const normalizes = typeof cordis.normalizeServiceName === "function";
	if (colonEra && !normalizes) {
		assert.fail("宿主已进入 `:` 代次且不再提供 `.` 归一化：客户端 inject 必须迁移到 `remote:<命名空间>`");
	}
	for (const name of associated) {
		assert.equal(await resolves(name, name), true, `宿主提供 ${name} 时 inject ${name} 应能解析`);
		if (normalizes) {
			assert.equal(await resolves(name.replace(".", ":"), name), true, `宿主提供 ${name.replace(".", ":")} 时应经归一化解析 ${name}`);
		}
	}
});
