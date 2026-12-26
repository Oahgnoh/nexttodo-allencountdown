/** 将测试使用的源码模块转成 CommonJS，运行插件回归测试。 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";

const dir = mkdtempSync(join(tmpdir(), "countdown-test-"));
for (const name of ["icons", "lunar", "model", "i18n", "entry-date", "zodiac", "prefs", "reminders", "cards", "form-dialog-data", "agent"]) {
  const src = readFileSync(new URL(`../src/${name}.ts`, import.meta.url), "utf8");
  const out = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  writeFileSync(join(dir, `${name}.js`), out.outputText);
}
writeFileSync(join(dir, "package.json"), JSON.stringify({ type: "commonjs" }));

globalThis.nt = {
  id: () => "id-" + Math.random().toString(36).slice(2),
  storage: { keys: async () => [], get: async () => undefined, set: async () => {}, remove: async () => {} },
};

const require = createRequire(import.meta.url);
const lunar = require(join(dir, "lunar.js"));
const model = require(join(dir, "model.js"));
const i18n = require(join(dir, "i18n.js"));
const entryDate = require(join(dir, "entry-date.js"));
const zodiac = require(join(dir, "zodiac.js"));
const prefs = require(join(dir, "prefs.js"));
const reminders = require(join(dir, "reminders.js"));
const cards = require(join(dir, "cards.js"));
const formDialog = require(join(dir, "form-dialog-data.js"));
const { default: runModelTests } = await import("./model.test.mjs");
const { default: runReminderTests } = await import("./reminders.test.mjs");
const { default: runCardTests } = await import("./cards.test.mjs");
const { default: runFormDialogTests } = await import("./form-dialog.test.mjs");
const { default: runAgentTests } = await import("./agent.test.mjs");
const okModel = await runModelTests(model, i18n, lunar, entryDate, zodiac);
const okReminders = await runReminderTests(model, reminders, i18n, lunar, prefs);
const okCards = await runCardTests(model, cards, i18n);
await runFormDialogTests(model, formDialog);
await runAgentTests(model, require(join(dir, "agent.js")), reminders);
process.exit(okModel && okReminders && okCards ? 0 : 1);
