/** 最小 SemVer 2.0 范围匹配：精确版本与 caret（^x.y.z[-pre]）两种形式，够 engines.dsh 使用。 */

/** 解析版本：三段核心 + 可选预发布段；忽略构建元数据。 */
export function parseVersion(value) {
	const withoutBuild = String(value).split("+", 1)[0];
	const dash = withoutBuild.indexOf("-");
	const coreStr = dash === -1 ? withoutBuild : withoutBuild.slice(0, dash);
	const core = coreStr.split(".").map((part) => Number.parseInt(part, 10));
	return { core, pre: dash === -1 ? undefined : withoutBuild.slice(dash + 1).split(".") };
}

/** 比较两个已解析版本。 */
export function compareParsed(left, right) {
	for (let index = 0; index < Math.max(left.core.length, right.core.length); index += 1) {
		const x = left.core[index] ?? 0;
		const y = right.core[index] ?? 0;
		if (x !== y) return x > y ? 1 : -1;
	}
	if (left.pre === undefined && right.pre === undefined) return 0;
	if (left.pre === undefined) return 1;
	if (right.pre === undefined) return -1;
	for (let index = 0; index < Math.max(left.pre.length, right.pre.length); index += 1) {
		const lp = left.pre[index];
		const rp = right.pre[index];
		if (lp === undefined) return -1;
		if (rp === undefined) return 1;
		if (lp === rp) continue;
		const lNum = /^\d+$/u.test(lp);
		const rNum = /^\d+$/u.test(rp);
		if (lNum && rNum) return Number(lp) > Number(rp) ? 1 : -1;
		if (lNum !== rNum) return lNum ? -1 : 1;
		return lp > rp ? 1 : -1;
	}
	return 0;
}

/** 比较两个版本字符串。 */
export function compareVersions(a, b) {
	return compareParsed(parseVersion(a), parseVersion(b));
}

function matches(versionText, entry) {
	const version = parseVersion(versionText);
	if (version.core.length !== 3 || version.core.some((part) => !Number.isFinite(part))) return false;
	if (!entry.startsWith("^")) return entry === versionText;
	const base = parseVersion(entry.slice(1));
	if (base.core.length !== 3 || base.core.some((part) => !Number.isFinite(part))) return false;
	// 预发布版本只匹配「同一核心三段且比较器自身带预发布」的 caret 范围（node-semver 的预发布规则）。
	if (version.pre !== undefined) {
		if (base.pre === undefined) return false;
		if (base.core[0] !== version.core[0] || base.core[1] !== version.core[1] || base.core[2] !== version.core[2]) return false;
	}
	if (compareParsed(version, base) < 0) return false;
	const upper = base.core[0] > 0 ? { core: [base.core[0] + 1, 0, 0], pre: undefined } : { core: [0, base.core[1] + 1, 0], pre: undefined };
	return compareParsed(version, upper) < 0;
}

/** 版本是否被 `||` 连接的声明接受。 */
export function satisfies(version, range) {
	return String(range).split("||").map((entry) => entry.trim()).filter(Boolean).some((entry) => matches(version, entry));
}
