/** 提供方选择器描述必须覆盖 DSH 界面支持的 8 种语言。 */
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const module_ = await jiti.import(fileURLToPath(new URL("../src/hosts/dsh.ts", import.meta.url)));
const LOCALES = ["en", "zh", "ja", "es", "fr", "de", "ru", "pt"];

for (const [kind, Provider] of [["search", module_.FreeFirstProvider], ["fetch", module_.LocalFirstFetchProvider]]) {
  test(`${kind} provider description covers every DSH locale`, () => {
    const provider = new Provider({});
    for (const locale of LOCALES) {
      const text = provider.description[locale];
      assert.equal(typeof text, "string", `${kind}:${locale} missing`);
      assert.ok(text.trim().length > 20, `${kind}:${locale} too short`);
    }
  });
}
