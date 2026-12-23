/** 编译期契约：插件的两个提供方实现必须仍满足当前宿主 `@deepseek-ai/dsh-web` 的接口。 */
import type { WebFetchProvider, WebSearchProvider } from "@deepseek-ai/dsh-web";
import type { FreeFirstProvider, LocalFirstFetchProvider } from "./lib/index.js";

declare const search: FreeFirstProvider;
declare const localFetch: LocalFirstFetchProvider;

const asSearch: WebSearchProvider = search;
const asFetch: WebFetchProvider = localFetch;
void asSearch;
void asFetch;
