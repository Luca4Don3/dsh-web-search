/** 文档与元数据必须一致：README 支持矩阵、engines.dsh、dsh-web peer 声明同一组版本。 */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const readme = readFileSync(join(root, "README.md"), "utf8");
const declared = (range) => range.split("||").map((p) => p.trim()).filter((p) => p.length > 0);

test("engines.dsh 与 dsh-web peer 一致", () => {
  assert.deepEqual(declared(pkg.engines.dsh).sort(), declared(pkg.peerDependencies["@deepseek-ai/dsh-web"]).sort());
});

test("README 支持矩阵与 engines.dsh 一致", () => {
  const start = readme.indexOf("| 宿主版本 |");
  assert.ok(start >= 0, "README 缺少支持矩阵表");
  const end = readme.indexOf("\n\n", start);
  const table = readme.slice(start, end < 0 ? undefined : end);
  const documented = [...table.matchAll(/^\|\s*`(\d+\.\d+\.\d+[^`]*)`/gmu)].map((m) => m[1].trim()).sort();
  assert.deepEqual(documented, declared(pkg.engines.dsh).sort());
});
