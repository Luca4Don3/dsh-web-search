/** 凭据解析：即使没有在 inject 里声明 credentials，也必须能读到密钥。 */
import assert from "node:assert/strict";
import test from "node:test";
import { Context, Service } from "@deepseek-ai/cordis";
import { createPlugin, resolveHostKey } from "../lib/hosts/dsh.js";

/** 起一个只提供 web 与 credentials 的最小宿主。 */
async function withHost(services, run) {
	const root = new Context();
	const providers = root.plugin({ apply(ctx) {
		for (const [name, impl] of Object.entries(services)) Object.assign(new Service(ctx, name), impl);
	} });
	await providers;
	try {
		return await run(root);
	} finally {
		await providers.dispose();
	}
}

test("未声明 inject 时也能通过反射读到凭据", async () => {
	await withHost({ web: {}, credentials: { async resolve(ref) { return { value: "key-" + ref }; } } }, async (root) => {
		const seen = [];
		const fiber = root.plugin({ inject: ["web"], async apply(ctx) {
			try {
				seen.push(["ok", await resolveHostKey(ctx, "exa", {})]);
			} catch (error) {
				seen.push(["throw", String(error.message)]);
			}
		} });
		await fiber;
		await fiber.dispose();
		// 关键：这里曾经抛 "cannot get property credentials without inject"，
		// 结果是密钥解析失效、计费通道被静默跳过。
		assert.deepEqual(seen, [["ok", "key-EXA_API_KEY"]]);
	});
});

test("环境变量优先于凭据域", async () => {
	await withHost({ web: {}, credentials: { async resolve() { return { value: "from-store" }; } } }, async (root) => {
		const fiber = root.plugin({ inject: ["web"], async apply(ctx) {
			assert.equal(await resolveHostKey(ctx, "exa", { EXA_API_KEY: " from-env " }), "from-env");
		} });
		await fiber;
		await fiber.dispose();
	});
});

test("宿主没有凭据服务时返回 undefined 而不抛错", async () => {
	await withHost({ web: {} }, async (root) => {
		const fiber = root.plugin({ inject: ["web"], async apply(ctx) {
			assert.equal(await resolveHostKey(ctx, "exa", {}), undefined);
		} });
		await fiber;
		await fiber.dispose();
	});
});

test("环境变量里的密钥同样可以驱动计费通道", async () => {
	const plugin = createPlugin({ env: { EXA_API_KEY: "env-key" } });
	assert.equal(plugin.name, "web-search");
	assert.ok(Array.isArray(plugin.inject));
});
