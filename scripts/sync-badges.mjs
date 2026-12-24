import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const dir = process.argv[2];
const pkg = JSON.parse(readFileSync(dir + "/package.json", "utf8"));
const repo = execFileSync("git", ["-C", dir, "remote", "get-url", "origin"], { encoding: "utf8" }).trim()
  .replace(/^git@([^:]+):/, "https://$1/").replace(/\.git$/, "").replace(/^https?:\/\/github\.com\//, "");

const version = "https://img.shields.io/badge/version-" + pkg.version + "-blue";
const ci = "https://github.com/" + repo + "/actions/workflows/ci.yml/badge.svg";
const license = "https://img.shields.io/badge/license-MITNC-green";
const node = "https://img.shields.io/badge/node-%E2%89%A524-brightgreen";
const topic = "https://img.shields.io/badge/topic-dsh--plugin-blueviolet";

// 插件页只放静态徽章：CI 状态依赖 GitHub 动态接口，在受限网络或未登录环境里
// 常常渲染成「repo not found」，比没有徽章更糟。README 里仍保留在线 CI 徽章。
const pageBadgeList = [
  "[" + "![version](" + version + ")](" + "https://github.com/" + repo + "/releases" + ")",
  "[" + "![license](" + license + ")](https://github.com/" + repo + "/blob/main/LICENSE)",
  "[" + "![node](" + node + ")](https://github.com/" + repo + "/blob/main/package.json)",
  "[" + "![topic](" + topic + ")](https://github.com/topics/dsh-plugin)",
];
// 同一行用空格分隔：markdown 里换行会变成各自独立的段落，行距会被拉得很大。
const pageBadges = pageBadgeList.join(" ");

for (const file of ["/locale/detail.zh.md", "/locale/detail.en.md"]) {
  const path = dir + file;
  const lines = readFileSync(path, "utf8").split("\n");
  const start = lines.findIndex((line) => line.startsWith("[!["));
  if (start < 0) throw new Error("badge block not found in " + file);
  let end = start;
  while (end < lines.length && (lines[end].startsWith("[![") || lines[end] === "")) end += 1;
  lines.splice(start, end - start, pageBadges, "");
  writeFileSync(path, lines.join("\n"));
}

const readme = dir + "/README.md";
const readmeLines = readFileSync(readme, "utf8").split("\n");
const readmeStart = readmeLines.findIndex((line) => line.startsWith("[!["));
let readmeEnd = readmeStart;
while (readmeEnd < readmeLines.length && (readmeLines[readmeEnd].startsWith("[![") || readmeLines[readmeEnd] === "")) readmeEnd += 1;
const readmeBadges = ["[" + "![CI](" + ci + ")](" + "https://github.com/" + repo + "/actions/workflows/ci.yml" + ")", ...pageBadgeList].join(" ");
readmeLines.splice(readmeStart, readmeEnd - readmeStart, readmeBadges, "");
writeFileSync(readme, readmeLines.join("\n"));
console.log(JSON.stringify({ version: pkg.version, badges: 5 }));
