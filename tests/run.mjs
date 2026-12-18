/** 把 src/model.ts 与 src/icons.ts 转成 CommonJS 后运行 tests/model.test.mjs。 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";

const dir = mkdtempSync(join(tmpdir(), "countdown-test-"));
for (const name of ["icons", "model", "i18n"]) {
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
const model = require(join(dir, "model.js"));
const i18n = require(join(dir, "i18n.js"));
const { default: runModelTests } = await import("./model.test.mjs");
const ok = await runModelTests(model, i18n);
process.exit(ok ? 0 : 1);
