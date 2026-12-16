/**
 * 测试专用临时目录：统一登记，文件跑完自动删除。
 *
 * 约定：所有落在项目 .temp/ 下的测试目录都必须走这里创建，
 * 否则跑一轮测试就会留下几十个空目录（历史上清理时扫出过 141 项）。
 */
import { mkdir, mkdtemp, rm, rmdir } from "node:fs/promises";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { after } from "node:test";
import { join } from "node:path";

const created = [];
const bases = new Set();

after(async () => {
  for (const directory of created) {
    await rm(directory, { recursive: true, force: true }).catch(() => undefined);
  }
  // 基目录可能被多个测试文件共用（如 .temp/quota-validation），
  // 因此只在它已经空了的时候收掉，绝不递归删除——那会把别的文件正在用的夹具一起删掉。
  for (const base of bases) {
    await rmdir(base).catch(() => undefined);
  }
});

/** 异步创建临时目录并登记清理。 */
export async function tempDir(base, prefix) {
  bases.add(base);
  await mkdir(base, { recursive: true });
  const directory = await mkdtemp(join(base, prefix));
  created.push(directory);
  return directory;
}

/** 同步版本；仅用于必须在模块顶层创建目录的场景。 */
export function tempDirSync(base, prefix) {
  bases.add(base);
  mkdirSync(base, { recursive: true });
  const directory = mkdtempSync(join(base, prefix));
  created.push(directory);
  return directory;
}

/** 手动登记一个已创建、但需要清理的目录。 */
export function track(directory) {
  created.push(directory);
  return directory;
}

/** 登记多个测试文件共用的基目录：仅在空目录时 rmdir，绝不递归删除。 */
export function trackBase(base) {
  bases.add(base);
  return base;
}

/** 立即删除并注销。 */
export async function drop(directory) {
  const index = created.indexOf(directory);
  if (index >= 0) created.splice(index, 1);
  await rm(directory, { recursive: true, force: true }).catch(() => undefined);
}

/** 同步立即删除并注销。 */
export function dropSync(directory) {
  const index = created.indexOf(directory);
  if (index >= 0) created.splice(index, 1);
  rmSync(directory, { recursive: true, force: true });
}
