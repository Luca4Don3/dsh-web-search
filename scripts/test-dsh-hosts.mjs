/** 每个官方宿主使用独立进程、该版 Web/Cordis 与插件自己的运行依赖；不改安装版。 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const own = createRequire(join(root, "package.json"));
const hosts = process.argv.slice(2);
if (!hosts.length) hosts.push(join(root, "node_modules"));
await mkdir(join(root, ".temp"), { recursive: true });
// 每次运行都会新建证据目录；先清掉上一轮的，只保留最新一份，避免无限堆积。
for (const name of await readdir(join(root, ".temp")).catch(() => [])) {
	if (name.startsWith("dsh-hosts-")) await rm(join(root, ".temp", name), { recursive: true, force: true });
}
const run = await mkdtemp(join(root, ".temp", "dsh-hosts-"));
const results = [];

/** 宿主树缺包时返回 false，只有调用方显式要求必需包才抛出。 */
function resolveFrom(resolver, name) {
	try {
		return resolver.resolve(`${name}/package.json`);
	} catch (error) {
		if (error.code === "MODULE_NOT_FOUND") return undefined;
		throw error;
	}
}

/** 用宿主树里的 TypeScript 对插件入口的 d.ts 做一遍提供方契约检查（宿主不发布 d.ts 时跳过）。 */
function typecheck(stage) {
	const dshTypes = join(stage, "node_modules", "@deepseek-ai", "dsh-web", "lib", "types", "index.d.ts");
	const typescript = resolveFrom(own, "typescript");
	if (!typescript || !resolveFrom(own, "@types/node")) return { status: null, skipped: "toolchain" };
	if (!existsSync(dshTypes)) {
		return { status: null, skipped: "host d.ts" };
	}
	const child = spawnSync(process.execPath, [
		join(dirname(typescript), "bin", "tsc"),
		"--noEmit", "--strict", "--skipLibCheck",
		"--module", "nodenext", "--moduleResolution", "nodenext", "--target", "es2023", "--types", "node",
		"types-contract.ts",
	], { cwd: stage, encoding: "utf8", timeout: 45_000, env: { PATH: process.env.PATH } });
	process.stdout.write(child.stdout ?? "");
	process.stderr.write(child.stderr ?? "");
	return { status: child.status, signal: child.signal, output: `${child.stdout ?? ""}${child.stderr ?? ""}` };
}

for (const [index, modules] of hosts.entries()) {
	const host = createRequire(join(resolve(modules), "..", "package.json"));
	const manifest = JSON.parse(await readFile(host.resolve("@deepseek-ai/dsh-web/package.json"), "utf8"));
	const stage = join(run, `${index}-${manifest.version}`);
	const scope = join(stage, "node_modules", "@deepseek-ai");
	await mkdir(scope, { recursive: true });
	await mkdir(join(stage, "node_modules", "@types"), { recursive: true });
	await cp(join(root, "lib"), join(stage, "lib"), { recursive: true });
	await cp(join(root, "client"), join(stage, "client"), { recursive: true });
	for (const file of ["web-contract.test.mjs", "webserver-contract.test.mjs", "client-inject.test.mjs", "types-contract.ts"]) {
		await cp(join(root, "tests", "hosts", file), join(stage, file));
	}
	await writeFile(join(stage, "package.json"), JSON.stringify({ private: true, type: "module" }));
	for (const name of ["cordis", "dsh-web", "dsh-llm", "dsh-tools", "dsh-system-prompt", "dsh-tool-web"]) {
		const entry = name === "dsh-llm"
			? (resolveFrom(createRequire(host.resolve("@deepseek-ai/dsh-web/package.json")), `@deepseek-ai/${name}`) ?? resolveFrom(host, `@deepseek-ai/${name}`))
			: resolveFrom(host, `@deepseek-ai/${name}`);
		if (entry) await symlink(dirname(entry), join(scope, name), "dir");
		else if (["cordis", "dsh-web"].includes(name)) throw new Error(`宿主缺少 @deepseek-ai/${name}（${modules}）`);
	}
	await symlink(dirname(own.resolve("@deepseek-ai/schemastery/package.json")), join(scope, "schemastery"), "dir");
	await symlink(dirname(own.resolve("undici/package.json")), join(stage, "node_modules", "undici"), "dir");
	await symlink(dirname(own.resolve("@types/node/package.json")), join(stage, "node_modules", "@types", "node"), "dir");
	// 官方 WebServer 是可选的宿主面：装了它才跑路由契约。
	let routes = false;
	const webserver = resolveFrom(host, "@deepseek-ai/dsh-host-webserver");
	if (webserver) {
		await symlink(dirname(webserver), join(scope, "dsh-host-webserver"), "dir");
		const web = createRequire(webserver);
		for (const dependency of ["compression", "ipaddr.js", "negotiator"]) {
			const entry = resolveFrom(web, dependency);
			if (!entry) throw new Error(`dsh-host-webserver 缺少运行依赖 ${dependency}`);
			await symlink(dirname(entry), join(stage, "node_modules", dependency), "dir");
		}
		routes = true;
	}
	const tests = ["web-contract.test.mjs", "client-inject.test.mjs"];
	if (routes) tests.push("webserver-contract.test.mjs");
	const cordis = JSON.parse(await readFile(host.resolve("@deepseek-ai/cordis/package.json"), "utf8"));
	console.log(`\n=== official Web ${manifest.version}; Cordis ${cordis.version}; routes ${routes ? "checked" : "skipped"} ===`);
	const child = spawnSync(process.execPath, ["--test", "--test-timeout=30000", ...tests], {
		cwd: stage, encoding: "utf8", timeout: 45_000,
		env: { PATH: process.env.PATH, HOME: join(stage, "home"), TMPDIR: stage },
	});
	process.stdout.write(child.stdout ?? "");
	process.stderr.write(child.stderr ?? "");
	const types = typecheck(stage);
	const result = {
		web: manifest.version,
		cordis: cordis.version,
		routes,
		status: child.status,
		typecheck: types.status,
		skipped: types.skipped,
		signal: child.signal,
		error: child.error?.message,
	};
	results.push(result);
	const typeLog = types.output ? `\n=== typecheck (status=${String(types.status)}) ===\n${types.output}` : "";
	await writeFile(join(stage, "test.log"), `${child.stdout ?? ""}${child.stderr ?? ""}${typeLog}`);
}
await writeFile(join(run, "results.json"), JSON.stringify(results, null, 2) + "\n");
console.log(`\nEvidence: ${run}`);
assert.ok(results.every((result) => result.status === 0), "官方宿主矩阵存在失败，见各版本 test.log");
assert.ok(results.every((result) => result.typecheck === 0 || result.typecheck === null), "类型契约检查失败，见各版本 test.log");
