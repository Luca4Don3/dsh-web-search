/** DSH webServer 路由鉴权与同源保护测试：不触网、不碰真实文件系统状态。 */
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const { createPlugin } = await jiti.import(fileURLToPath(new URL("../src/hosts/dsh.ts", import.meta.url)));

function mountRoutes(connection = undefined) {
	const routes = new Map();
	const cleanups = [];
	const webServer = {
		register(route) {
			routes.set(route.path, route);
			return () => { routes.delete(route.path); };
		},
	};
	const ctx = {
		web: {
			registerSearchProvider: () => () => {},
			registerFetchProvider: () => () => {},
		},
		effect(fn) {
			const dispose = fn();
			if (typeof dispose === "function") cleanups.push(dispose);
		},
		inject(deps, fn) {
			if (deps.includes("webServer")) {
				fn({
					get: (name) => (name === "webServer" ? webServer : name === "connection" ? connection : undefined),
					effect: (cb) => {
						const dispose = cb();
						if (typeof dispose === "function") cleanups.push(dispose);
					},
				});
			}
		},
	};
	return { ctx, routes, dispose: async () => { for (const fn of cleanups) await fn(); } };
}

function captureResponse() {
	let status = 200;
	const headers = {};
	let body = "";
	return {
		response: {
			set statusCode(code) { status = code; },
			get statusCode() { return status; },
			writeHead(code, map) {
				status = code;
				for (const [k, v] of Object.entries(map)) headers[k.toLowerCase()] = v;
			},
			setHeader(k, v) { headers[k.toLowerCase()] = v; },
			end(chunk = "") { body += String(chunk); },
		},
		result: () => ({ status, headers, body }),
	};
}

test("/web-search/clear-cooldown 拒绝跨站与未鉴权请求，允许同源 POST", async () => {
	const stateDirectory = await mkdtemp(join(tmpdir(), "dsh-routes-test-"));
	let rejectCode;
	const mounted = mountRoutes({ requestRejection: () => rejectCode });
	try {
		createPlugin({ env: {} }).apply(mounted.ctx, { stateDirectory });
		const route = mounted.routes.get("/web-search/clear-cooldown");
		assert.ok(route && typeof route.handler === "function");

		// 非 POST 返回 405 且带 Allow: POST
		const badMethod = captureResponse();
		await route.handler({ method: "GET", headers: { host: "127.0.0.1:3000" } }, badMethod.response);
		assert.equal(badMethod.result().status, 405);
		assert.equal(badMethod.result().headers.allow, "POST");

		// connection.requestRejection 返回 401 时拒绝
		rejectCode = 401;
		const unauth = captureResponse();
		await route.handler({ method: "POST", headers: { host: "127.0.0.1:3000" } }, unauth.response);
		assert.equal(unauth.result().status, 401);
		rejectCode = undefined;

		// 跨站 Origin 返回 403
		const crossOrigin = captureResponse();
		await route.handler({
			method: "POST",
			headers: { host: "127.0.0.1:3000", origin: "https://evil.example" },
		}, crossOrigin.response);
		assert.equal(crossOrigin.result().status, 403);

		// 跨站 Sec-Fetch-Site 返回 403
		const crossSite = captureResponse();
		await route.handler({
			method: "POST",
			headers: { host: "127.0.0.1:3000", "sec-fetch-site": "cross-site" },
		}, crossSite.response);
		assert.equal(crossSite.result().status, 403);

		// 同源 POST 正常清理并返回 JSON
		const ok = captureResponse();
		await route.handler({
			method: "POST",
			headers: { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000", "sec-fetch-site": "same-origin" },
		}, ok.response);
		assert.equal(ok.result().status, 200);
		assert.deepEqual(JSON.parse(ok.result().body), { cleared: 0 });
	} finally {
		await mounted.dispose();
		await rm(stateDirectory, { recursive: true, force: true });
	}
});

test("/web-search/github-update 的 HEAD 拒绝响应不发送正文", async () => {
	const stateDirectory = await mkdtemp(join(tmpdir(), "dsh-routes-head-"));
	const mounted = mountRoutes({ requestRejection: () => 401 });
	try {
		createPlugin({ env: {} }).apply(mounted.ctx, { stateDirectory });
		const route = mounted.routes.get("/web-search/github-update");
		assert.ok(route && typeof route.handler === "function");

		const head = captureResponse();
		await route.handler({ method: "HEAD", url: "/web-search/github-update", headers: { host: "127.0.0.1:3000" } }, head.response);
		assert.equal(head.result().status, 401);
		assert.equal(head.result().body, "");
	} finally {
		await mounted.dispose();
		await rm(stateDirectory, { recursive: true, force: true });
	}
});
