/** 计时日志文件：debugTiming 打开时写文件，关闭时不落盘。 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSearchEngine } from "../lib/search/index.js";

const mcpOk = () => new Response(JSON.stringify({
	result: { content: [{ type: "text", text: "标题\nURL: https://example.test" }] },
}), { status: 200, headers: { "content-type": "application/json" } });

async function run(onTiming) {
	const dir = await mkdtemp(join(tmpdir(), "timing-file-"));
	const engine = createSearchEngine({ allowBillable: false, retries: 0, stateDirectory: dir }, {
		env: {},
		resolveKey: async () => undefined,
		fetch: async () => mcpOk(),
		...(onTiming === undefined ? {} : { onTiming }),
	});
	try {
		await engine.searchAnnotated({ query: "x" });
	} finally {
		await engine.dispose();
	}
	return dir;
}

test("回调可以把行追加到文件，且不含查询内容", async () => {
	const dir = await mkdtemp(join(tmpdir(), "timing-sink-"));
	const logPath = join(dir, "timing.log");
	try {
		const lines = [];
		const engine = createSearchEngine({ allowBillable: false, retries: 0, stateDirectory: dir }, {
			env: {},
			resolveKey: async () => undefined,
			fetch: async () => mcpOk(),
			onTiming: (event) => {
				lines.push(`${event.backend}/${event.channel} ${event.phase}`);
			},
		});
		await engine.searchAnnotated({ query: "机密查询" });
		await engine.dispose();
		await writeFile(logPath, lines.join("\n") + "\n", { mode: 0o600 });
		const text = await readFile(logPath, "utf8");
		assert.match(text, /exa\/free start/u);
		assert.match(text, /exa\/free ok/u);
		assert.ok(!text.includes("机密查询"), "日志不得包含查询内容");
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("不注册回调时不会创建任何计时文件", async () => {
	const dir = await run(undefined);
	try {
		const listing = await readFile(join(dir, "timing.log"), "utf8").catch(() => undefined);
		assert.equal(listing, undefined);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
