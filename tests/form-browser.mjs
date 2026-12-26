/** Smoke-test the packed form in opaque iframes with a minimal NextTodo-style host. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const executable = process.argv[2];
if (!executable) throw new Error("Pass the path to a Chromium headless executable");
const form = await readFile(new URL("../dist/plugin/entry-form.html", import.meta.url), "utf8");
const profile = await mkdtemp(join(tmpdir(), "countdown-form-browser-"));

function child(config) {
  const tell = (kind, value) => parent.postMessage({ kind, value }, "*");
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  let back;
  window.nt = {
    context: { args: config.args, language: config.language, layout: config.layout, theme: { dark: config.dark }, can: {} },
    on() {},
    storage: { get: async () => undefined, set: async () => {} },
    device: { storage: { set: async (_key, draft) => tell("checkpoint", draft) } },
    ui: { close: (out) => { tell("close", out); return new Promise(() => {}); }, onBack: (fn) => { back = fn; } },
  };
  addEventListener("error", (e) => tell("error", e.message));
  addEventListener("unhandledrejection", (e) => tell("error", String(e.reason)));
  addEventListener("DOMContentLoaded", () => {
    new ResizeObserver(() => tell("height", Math.ceil(document.documentElement.getBoundingClientRect().height))).observe(document.documentElement);
    setTimeout(() => {
      const root = document.documentElement;
      const name = document.querySelector(".name-input");
      const note = document.querySelector(".note-input");
      const save = document.querySelector(".d-save");
      check(root.dataset.layout === config.layout && root.dataset.scheme === (config.dark ? "dark" : "light"), "theme/layout not applied");
      check(root.lang === (config.language === "en" ? "en" : "zh-CN"), "language not applied");
      check(save.getBoundingClientRect().height >= 44 && root.scrollWidth <= root.clientWidth, "overflow or undersized Save");
      check(document.activeElement !== name, "name autofocus opens mobile keyboard");
      if (!config.args.draft) {
        check(!name.value && !note.value, "new form was not empty");
        save.click();
        check(name.getAttribute("aria-invalid") === "true", "empty name should not submit");
        name.value = config.language === "en" ? "A long name for testing wrapping ".repeat(2).slice(0, 60) : "试装版长名称".repeat(10);
        note.value = "Note / 备注 ".repeat(20).slice(0, 200);
        for (const el of [name, note]) el.dispatchEvent(new Event("input", { bubbles: true }));
        name.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }));
        check(!save.hasAttribute("aria-busy"), "composition triggered save");
        document.querySelector(".icon-trigger").click();
        document.querySelector('[data-shape="rounded"].shape-choice').click();
        back();
        check(!document.querySelector(".icon-sheet").classList.contains("open"), "Back did not close icon picker first");
        document.querySelector(".date-row").click();
        check(!!document.querySelector(".picker-overlay:not([hidden])"), "date picker did not open");
        back();
        check(!document.querySelector(".picker-overlay"), "Back did not close date picker first");
        tell("ready", null);
      } else {
        check(name.value === config.args.draft.name && note.value === config.args.draft.note, "draft fields were not restored");
        check(document.querySelector(".preview-icon").dataset.shape === "rounded", "restored draft lost its shape");
        tell("ready", { height: Math.ceil(root.getBoundingClientRect().height), bottom: save.getBoundingClientRect().bottom });
        addEventListener("message", ({ data, source }) => {
          if (source !== parent || data !== "submit") return;
          save.click();
          save.click();
          check(save.hasAttribute("aria-busy"), "save was not protected while closing");
        });
      }
    }, 20);
  });
}

function host(form) {
  const root = document.querySelector("main");
  root.textContent = "RUNNING: host ready";
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const test = async ({ width, layout, language, dark }) => {
    const area = document.createElement("section");
    area.style.width = width + "px";
    area.innerHTML = '<nav>Bottom navigation</nav><div class="scrim"></div><div class="modal"><header>Host dialog <button>×</button></header><div class="scroll"></div></div>';
    document.body.append(area);
    const scroll = area.querySelector(".scroll");
    const initial = { id: "preview-id", type: "countdown", name: "", note: "", date: "2026-12-26", icon: "timer", color: "green", shape: "circle", repeat: "none", remind: [0], order: 0 };
    const tokenCSS = `:root{--nt-font:system-ui;--nt-font-size:16px;--nt-line-height:1.5;--nt-radius:12px;--nt-text:${dark ? "#eee" : "#171717"};--nt-surface:${dark ? "#202020" : "#fff"};--nt-text-variant:${dark ? "#ddd" : "#333"};--nt-primary:#6655bb;--nt-outline:#888;--nt-outline-variant:#aaa}nt-row{display:block;min-height:48px}nt-row[hidden]{display:none}nt-button{display:inline-flex;align-items:center;padding:0 14px}nt-segmented{display:inline-block}`;
    let checkpoint;
    const render = (draft) => new Promise((resolve, reject) => {
      const frame = document.createElement("iframe");
      frame.setAttribute("sandbox", "allow-scripts");
      const config = { args: { initial, draft, key: "test", isNew: !draft }, layout, language, dark };
      const mock = `<style>${tokenCSS}</style><script>(${childSource})(${JSON.stringify(config)});<\/script>`;
      frame.srcdoc = form.replace(/<head>/i, (head) => head + mock);
      let submissionCount = 0;
      const receive = ({ source, data }) => {
        if (source !== frame.contentWindow) return;
        const { kind, value } = data;
        root.textContent = `RUNNING: ${layout} ${draft ? "restore" : "new"} ${kind}`;
        if (kind === "error") reject(new Error(value));
        if (kind === "height") frame.style.height = `${value}px`;
        if (kind === "checkpoint") checkpoint = value;
        if (kind === "ready" && !draft) {
          area.querySelector("header button").onclick = () => resolve(null);
          area.querySelector("header button").click();
        } else if (kind === "ready") {
          frame.style.height = `${value.height}px`;
          area.querySelector(".modal").style.maxHeight = "330px"; // Simulate the space left above an on-screen keyboard.
          setTimeout(() => {
            try {
              const bottomNav = area.querySelector("nav").getBoundingClientRect();
              check(document.elementFromPoint(bottomNav.left + 30, bottomNav.bottom - 12)?.closest(".modal"), "host modal did not cover navigation");
              check(scroll.scrollHeight > scroll.clientHeight, "host scroll is not available in reduced height");
              scroll.scrollTop = scroll.scrollHeight;
              check(frame.getBoundingClientRect().top + value.bottom <= scroll.getBoundingClientRect().bottom + 1, "Save is not reachable by scrolling");
              frame.contentWindow.postMessage("submit", "*");
            } catch (e) { reject(e); }
          }, 25);
        }
        if (kind === "close" && draft) {
          ++submissionCount;
          setTimeout(() => {
            try { check(submissionCount === 1, "duplicate submit"); resolve(value); } catch (e) { reject(e); }
          }, 25);
        }
      };
      addEventListener("message", receive);
      scroll.replaceChildren(frame);
    });
    check(await render(null) === null && checkpoint?.shape === "rounded" && checkpoint.note.length === 200, "native × did not leave a restorable draft");
    const submitted = await render(checkpoint);
    check(submitted.kind === "submit" && submitted.draft.name === checkpoint.name, "restored form did not submit its draft");
    area.remove();
  };
  (async () => {
    await test({ width: 320, layout: "narrow", language: "zh", dark: true });
    await test({ width: 520, layout: "wide", language: "en", dark: false });
    root.textContent = "PASS: packed form, 320px / 520px, zh / en, dark / light, empty / long, native close, draft, back, scroll and save";
  })().catch((err) => { root.textContent = `FAIL: ${err.message}`; });
}

const json = (value) => JSON.stringify(value).replace(/</g, "\\u003c");
const server = createServer((_req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(`<!doctype html><style>body{margin:0}section{position:relative;height:620px;background:#eee}nav,.modal{position:absolute;bottom:0;left:0;right:0}nav{height:50px}.scrim{position:absolute;inset:0;background:#0005}.modal{z-index:31;max-height:92%;display:flex;flex-direction:column;overflow:hidden;background:#ccc;padding-bottom:16px;border-radius:28px 28px 0 0}header{padding:14px}.scroll{overflow:auto;padding-bottom:8px}iframe{display:block;width:100%;height:0;border:0}</style><main>RUNNING</main><script>const childSource=${json(child.toString())};(${host.toString()})(${json(form)});</script>`);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
try {
  const chrome = spawn(executable, ["--headless", "--disable-gpu", "--enable-logging=stderr", `--user-data-dir=${profile}`, "--window-size=900,760", "--virtual-time-budget=5000", "--dump-dom", `http://127.0.0.1:${server.address().port}`]);
  let out = "", err = "";
  chrome.stdout.on("data", (chunk) => { out += chunk; });
  chrome.stderr.on("data", (chunk) => { err += chunk; });
  const exitCode = await new Promise((resolve, reject) => { chrome.once("error", reject); chrome.once("close", resolve); });
  assert.equal(exitCode, 0, err);
  const result = out.match(/<main>([^<]*)<\/main>/)?.[1] ?? "no browser result";
  assert.match(result, /^PASS:/, `${result}\n${err.slice(-2000)}`);
  console.log(result);
} finally {
  server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
