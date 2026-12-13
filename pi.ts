/**
 * Pi 扩展入口。
 *
 * Pi 的包管理器按 `package.json` 的 `pi.extensions` 加载本文件，
 * 因此这里只引入 Pi 宿主适配层，绝不触碰任何 DSH 专属依赖。
 *
 * 同一个包在 DSH 侧由 `lib/index.js`（Cordis 插件）加载，
 * 两边共享 `src/` 下的宿主无关内核。
 *
 * @module dsh-web-search/pi-entry
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import piWebSearch, { type WebSearchOptions } from "./src/hosts/pi.js";
import piWebFetch, { type WebFetchOptions } from "./src/hosts/pi-fetch.js";

/**
 * 两个适配层的选项合并。两侧字段互不重叠：
 * 搜索侧是凭据存储 / 额度管理器 / 时钟，抓取侧是解析与传输注入点。
 */
export type PiEntryOptions = WebSearchOptions & WebFetchOptions;

/**
 * 确保本扩展注册的工具出现在激活列表里。
 *
 * Pi 恢复旧会话时会用会话记录里的 `toolsAdded` 覆盖工具集：如果会话创建时
 * `web_fetch` 还不存在，恢复后即使扩展已经注册了它，它也不会被激活。
 * 但补齐不能盖过用户意图：用户在设置里用 `-web_search` 关掉的工具，
 * 一旦被这里加回去就等于「关不掉」。因此只在会话是「恢复 / fork」时才补，
 * 且本进程里记下用户在启动配置中明确缺席的工具，永不补回。
 *
 * @param pi - Pi 扩展 API。
 * @param reason - 会话建立原因，来自 `session_start` 事件。
 * @param disabled - 本进程内已被用户关掉的工具名。
 * @param seen - 本进程内至少活跃过一次的工具名，用来区分「用户中途关掉」与「会话记录陈旧」。
 */
function ensureOwnToolsActive(pi: ExtensionAPI, reason: string, disabled: Set<string>, seen: Set<string>): void {
	const wanted = ["web_search", "web_fetch"] as const;
	const active = pi.getActiveTools();
	if (reason !== "resume" && reason !== "fork") {
		// 当前配置建立的会话：缺席就是用户关掉了它，记下来别再碰。
		for (const name of wanted) if (active.includes(name)) seen.add(name); else disabled.add(name);
		return;
	}
	// 本进程内活跃过、现在却不在列表里 = 用户在会话中关掉了它。
	// session_tree 在每次树导航都会触发（不只是 fork），不能把它当成「用户没关过」。
	for (const name of wanted) if (seen.has(name) && !active.includes(name)) disabled.add(name);
	const missing = wanted.filter((name) => !active.includes(name) && !disabled.has(name));
	if (missing.length > 0) pi.setActiveTools([...active, ...missing]);
	for (const name of wanted) if (active.includes(name) || missing.includes(name)) seen.add(name);
}

/**
 * 注册 `web_search` 与 `web_fetch` 两个工具，以及 `/web-search-auth` 命令。
 *
 * 两个工具各自独立注册与测试；这里只做组合：一侧失败不阻断另一侧，
 * 但失败必须抛出去，不能静默吞掉半个扩展。
 */
export default function dshWebSearch(pi: ExtensionAPI, options: PiEntryOptions = {}): void {
	// 两半各自注册：一侧失败不能连带另一侧静默消失，全部尝试后再统一抛出。
	const failures: unknown[] = [];
	try { piWebSearch(pi, options); } catch (error) { failures.push(error); }
	try { piWebFetch(pi, options); } catch (error) { failures.push(error); }
	// 加载阶段 runtime 尚未绑定，getActiveTools 会抛错；等会话事件再补。
	// session_start 覆盖启动与恢复，session_tree 覆盖 fork / switchSession 后的重新恢复。
	const disabled = new Set<string>();
	const seen = new Set<string>();
	const restore = (reason: string): void => {
		try {
			ensureOwnToolsActive(pi, reason, disabled, seen);
		} catch {
			// 事件触发时 runtime 仍不可用：下一个会话事件会重试。
		}
	};
	pi.on("session_start", (event) => {
		const reason = typeof (event as { reason?: unknown }).reason === "string" ? String((event as { reason?: unknown }).reason) : "startup";
		restore(reason);
	});
	// session_tree 在每次树导航后触发（fork、切换到别的分支都算），
	// 这里按 resume 语义补齐工具，但用户中途关掉的工具已被 seen/disabled 挡住。
	pi.on("session_tree", () => restore("resume"));
	if (failures.length > 0) throw new AggregateError(failures, "网页工具注册失败");
}

export { piWebSearch, piWebFetch };
