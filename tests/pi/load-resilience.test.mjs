/** 注册期环境变量非法时，扩展仍须加载：精确报错留给工具调用路径，而不是让整个扩展消失。 */
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

// 必须在加载前设置：provider 枚举在模块求值时读取一次路由配置。
process.env.PI_WEB_SEARCH_ALLOW_BILLABLE = "yes";

const jiti = createJiti(import.meta.url);
const loaded = await jiti.import(fileURLToPath(new URL("../../pi.ts", import.meta.url)));
const plugin = loaded.default ?? loaded;

const store = { kind: "none", read: async () => ({ status: "unavailable" }), clear: async () => ({ status: "unavailable" }) };

function setup() {
  const tools = [];
  const commands = [];
  plugin({
    registerTool: (tool) => tools.push(tool),
    registerCommand: (name, command) => commands.push({ name, ...command }),
    on: () => {},
  }, { credentialStore: store });
  return { tools, commands };
}

function searchTool(tools) {
  const tool = tools.find((candidate) => candidate.name === "web_search");
  assert.ok(tool, "缺少 web_search 工具");
  return tool;
}

test("路由环境变量非法时，扩展仍然加载并注册两个工具", () => {
  const { tools, commands } = setup();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), ["web_fetch", "web_search"]);
  assert.equal(commands.length, 1);
});

test("计费通道枚举退回匿名，不把只支持计费的通道列给模型", () => {
  const provider = JSON.stringify(searchTool(setup().tools).parameters.properties.provider);
  assert.match(provider, /exa/u);
  assert.doesNotMatch(provider, /serpapi/u);
});

test("调用时报出具体环境变量，而不是静默按匿名继续", async () => {
  await assert.rejects(
    () => searchTool(setup().tools).execute("call-1", { query: "测试查询" }, undefined),
    /PI_WEB_SEARCH_ALLOW_BILLABLE/u,
  );
});
