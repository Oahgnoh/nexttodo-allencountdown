/** 把 src 下的纯逻辑模块转成 CommonJS 后运行各测试文件。 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";

const dir = mkdtempSync(join(tmpdir(), "countdown-test-"));
for (const name of ["icons", "model", "time"]) {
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
const time = require(join(dir, "time.js"));
const { default: runModelTests } = await import("./model.test.mjs");
const { default: runTimeTests } = await import("./time.test.mjs");
const okModel = await runModelTests(model);
const okTime = await runTimeTests(time);
process.exit(okModel && okTime ? 0 : 1);
