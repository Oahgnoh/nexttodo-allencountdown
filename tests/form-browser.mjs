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
  // Exercise a full-height wheel in addition to the native select fallback.
  if (config.dark) customElements.define("nt-wheel", class extends HTMLElement {
    connectedCallback() {
      if (this.shadowRoot) return;
      this.value = this.getAttribute("value");
      this.style.height = "176px";
      this.attachShadow({ mode: "open" }).textContent = this.querySelector(`option[value="${this.value}"]`).label;
    }
  });
  addEventListener("DOMContentLoaded", () => {
    new ResizeObserver(() => tell("height", Math.ceil(document.documentElement.getBoundingClientRect().height))).observe(document.documentElement);
    setTimeout(async () => {
      const root = document.documentElement;
      const name = document.querySelector(".name-input");
      const note = document.querySelector(".note-input");
      const save = document.querySelector(".d-save");
      check(root.dataset.layout === config.layout && root.dataset.scheme === (config.dark ? "dark" : "light"), "theme/layout not applied");
      check(root.lang === (config.language === "en" ? "en" : "zh-CN"), "language not applied");
      check(save.getBoundingClientRect().height >= 44 && root.scrollWidth <= root.clientWidth, "overflow or undersized Save");
      check(document.activeElement !== name, "name autofocus opens mobile keyboard");
      const birthday = config.args.initial.type === "birthday";
      const change = (selector, prop, value) => {
        const control = document.querySelector(selector);
        control[prop] = value;
        control.dispatchEvent(new Event("change", { bubbles: true }));
      };
      const wheel = (kind) => `.picker-wheels > :nth-last-child(${{ year: 3, month: 2, day: 1 }[kind]})`;
      const select = (kind, value) => change(wheel(kind), "value", value);
      const date = document.querySelector(".date-row");
      date.tabIndex = 0; // The real clickable nt-row is keyboard focusable.
      const form = document.querySelector(".host-form-content");
      const layout = () => [root.getBoundingClientRect().height, date.offsetTop, note.offsetTop, save.offsetTop].join();
      const checkPicker = async (mode) => {
        const bounds = await new Promise((resolve) => {
          const receive = ({ source, data }) => {
            if (source !== parent || data?.kind !== "bounds") return;
            removeEventListener("message", receive);
            resolve(data);
          };
          addEventListener("message", receive);
          tell("measure", { mode, height: Math.ceil(root.getBoundingClientRect().height) });
        });
        const overlay = document.querySelector(".picker-overlay");
        const card = overlay.querySelector('[role="dialog"][aria-modal="true"]');
        const viewport = overlay.querySelector(".picker-viewport");
        const near = (a, b) => Math.abs(a - b) <= 2;
        for (let i = 0; i < 45; i++) {
          await new Promise(requestAnimationFrame);
          const rect = viewport.getBoundingClientRect();
          if (!viewport.classList.contains("measuring") && near(rect.top, bounds.top) && near(rect.bottom, bounds.bottom)) break;
        }
        for (const animation of overlay.getAnimations({ subtree: true })) animation.finish();
        const rect = card.getBoundingClientRect();
        const ok = card.querySelector(".picker-ok").getBoundingClientRect();
        check(form.inert && document.activeElement === card && date.getAttribute("aria-expanded") === "true", "background or focus not isolated");
        check(getComputedStyle(overlay).position === "fixed" && getComputedStyle(overlay).backgroundColor !== "rgba(0, 0, 0, 0)", "missing scrim");
        check(rect.top >= bounds.top - 2 && rect.bottom <= bounds.bottom + 2 && ok.height >= 44 && ok.bottom <= bounds.bottom + 2,
          `${mode}: clipped picker ${rect.top}..${rect.bottom}, host ${bounds.top}..${bounds.bottom}`);
        check(card.scrollWidth <= card.clientWidth && card.scrollHeight <= card.clientHeight + 1, "card overflow");
        if (config.layout === "wide") {
          check(near(rect.top + rect.bottom, bounds.top + bounds.bottom) && rect.width <= 380 && near(rect.left + rect.right, root.clientWidth), "desktop card not centered");
        } else check(near(rect.bottom, bounds.bottom) && near(rect.width, root.clientWidth), "sheet not bottom aligned");
        const body = card.querySelector(".picker-body");
        body.scrollTop = body.scrollHeight;
        check(card.querySelector(".picker-correspond").getBoundingClientRect().bottom <= ok.top + 1, "hint not reachable");
        body.scrollTop = 0;
      };
      const checkYearless = () => {
        const label = document.querySelector(".date-row .field-value").textContent;
        const summary = document.querySelector(".hero-summary").textContent;
        check(!/\d{4}|岁|years? old/.test(`${label} ${summary}`), "invented year or age");
        check(!document.querySelector(".badge-row:not([hidden])"), "age badge visible");
        check(root.scrollWidth <= root.clientWidth, "yearless form overflow");
      };
      if (!config.args.draft) {
        check(!name.value && !note.value, "new form was not empty");
        const emptyLayout = layout();
        const original = date.textContent;
        date.click();
        await checkPicker("empty");
        check(layout() === emptyLayout, "opening picker moved empty form");
        select("day", "15");
        document.querySelector(".picker-viewport").click();
        check(!form.inert && date.textContent === original && document.activeElement === date && layout() === emptyLayout, "backdrop failed to cancel");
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
        const longLayout = layout();
        date.click();
        check(!!document.querySelector(".picker-overlay:not([hidden])"), "date picker did not open");
        check(!!document.querySelector(".month-day-only") === birthday, "birthday switch on wrong type");
        await checkPicker("short");
        await checkPicker("scrolled");
        check(layout() === longLayout, "picker moved long form");
        if (birthday) change(".month-day-only", "checked", true);
        const esc = new KeyboardEvent("keydown", { key: "Escape", cancelable: true, bubbles: true });
        document.activeElement.dispatchEvent(esc);
        check(esc.defaultPrevented && !form.inert && !document.querySelector(".picker-overlay") && date.textContent === original, "Esc did not cancel just the picker");
        date.click();
        if (birthday) check(!document.querySelector(".month-day-only").checked, "Esc retained unconfirmed birthday mode");
        back();
        check(!document.querySelector(".picker-overlay"), "Back did not close date picker first");
        if (birthday) {
          document.querySelector(".date-row").click();
          change(".month-day-only", "checked", true);
          check(document.querySelector(".picker-wheels").childElementCount === 2, "year wheel was not removed");
          select("month", "2");
          select("day", "29");
          document.querySelector(".picker-ok").click();
          checkYearless();
          change(".form-calendar-seg", "value", "lunar");
          document.querySelector(".picker-cancel").click();
          check(document.querySelector(".form-calendar-seg").value === "solar", "cancel changed calendar");
          if (config.dark) {
            change(".form-calendar-seg", "value", "lunar");
            select("month", "6L");
            select("day", "30");
            document.querySelector(".picker-ok").click();
            checkYearless();
          }
        }
        tell("ready", null);
      } else {
        check(name.value === config.args.draft.name && note.value === config.args.draft.note, "draft fields were not restored");
        if (birthday) {
          checkYearless();
          document.querySelector(".date-row").click();
          check(document.querySelector(".month-day-only").checked, "restored draft lost yearless mode");
          change(".month-day-only", "checked", false);
          check(document.querySelector(".picker-wheels").childElementCount === 3, "cannot supply year");
          select("year", "2001");
          select("year", config.dark ? "2025" : "2000");
          if (config.dark) {
            check(document.querySelector(wheel("month")).value === "6L", "supplying a matching year lost the leap month");
            document.querySelector(".picker-cancel").click();
            checkYearless();
          } else {
            check(document.querySelector(wheel("day")).value === "29", "supplying a leap year lost February 29");
            document.querySelector(".picker-ok").click();
            check(document.querySelector(".date-row .field-value").textContent.includes("2000"), "year not restored");
          }
        }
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

function host(form, language) {
  const root = document.querySelector("main");
  root.textContent = "RUNNING: host ready";
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const test = async ({ width, layout, language, dark, type = "countdown" }) => {
    const area = document.createElement("section");
    area.style.width = width + "px";
    area.innerHTML = '<nav>Bottom navigation</nav><div class="scrim"></div><div class="modal"><header>Host dialog <button>×</button></header><div class="scroll"></div></div>';
    document.body.append(area);
    const scroll = area.querySelector(".scroll");
    const initial = { id: "preview-id", type, name: "", note: "", date: "2026-12-26", icon: "timer", color: "green", shape: "circle", repeat: "none", remind: [0], order: 0 };
    const tokenCSS = `:root{--nt-font:system-ui;--nt-font-size:16px;--nt-line-height:1.5;--nt-radius:12px;--nt-text:${dark ? "#eee" : "#171717"};--nt-surface:${dark ? "#202020" : "#fff"};--nt-text-variant:${dark ? "#ddd" : "#333"};--nt-primary:#6655bb;--nt-outline:#888;--nt-outline-variant:#aaa}nt-row{display:block;min-height:48px}nt-row[hidden]{display:none}nt-button{display:inline-flex;align-items:center;padding:0 14px}nt-segmented{display:inline-block}`;
    let checkpoint;
    const render = (draft) => new Promise((resolve, reject) => {
      const frame = document.createElement("iframe");
      frame.setAttribute("sandbox", "allow-scripts");
      // Programmatic .click() in this fixture does not grant real user activation.
      frame.allow = "focus-without-user-activation *";
      // A zero-height iframe can be throttled before the first ResizeObserver callback.
      frame.style.height = "320px";
      const stage = `${type} ${width} ${language} ${dark ? "dark" : "light"} ${draft ? "restore" : "new"}`;
      root.textContent = `RUNNING: ${stage} loading`;
      const config = { args: { initial, draft, key: "test", isNew: !draft }, layout, language, dark };
      const mock = `<style>${tokenCSS}</style><script>(${childSource})(${JSON.stringify(config)});<\/script>`;
      frame.srcdoc = form.replace(/<head>/i, (head) => head + mock);
      let submissionCount = 0;
      const receive = ({ source, data }) => {
        if (source !== frame.contentWindow || !frame.isConnected || !root.textContent.startsWith("RUNNING:")) return;
        const { kind, value } = data;
        if (kind !== "height") root.textContent = `RUNNING: ${stage} ${kind}`;
        if (kind === "error") reject(new Error(`${stage}: ${value}`));
        if (kind === "height") frame.style.height = `${value}px`;
        if (kind === "measure") {
          frame.style.height = `${value.height}px`;
          if (value.mode !== "empty") area.querySelector(".modal").style.maxHeight = "330px";
          scroll.scrollTop = value.mode === "scrolled" ? 112 : value.mode === "short" ? 50 : 0;
          const box = frame.getBoundingClientRect();
          const clip = scroll.getBoundingClientRect();
          frame.contentWindow.postMessage({ kind: "bounds", top: Math.max(0, clip.top - box.top), bottom: Math.min(box.height, clip.bottom - box.top) }, "*");
        }
        if (kind === "checkpoint") checkpoint = value;
        if (kind === "ready" && !draft) {
          removeEventListener("message", receive);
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
            removeEventListener("message", receive);
            try { check(submissionCount === 1, "duplicate submit"); resolve(value); } catch (e) { reject(e); }
          }, 25);
        }
      };
      addEventListener("message", receive);
      scroll.replaceChildren(frame);
    });
    check(await render(null) === null && checkpoint?.shape === "rounded" && checkpoint.note.length === 200, "native × did not leave a restorable draft");
    if (type === "birthday") check(checkpoint.date === (dark ? "06-30" : "02-29"), "wrong month/day stored");
    const submitted = await render(checkpoint);
    check(submitted.kind === "submit" && submitted.draft.name === checkpoint.name, "restored form did not submit its draft");
    if (type === "birthday") check(dark ? submitted.draft.date === "06-30" && submitted.draft.lunar?.leap : submitted.draft.date === "2000-02-29" && !submitted.draft.lunar, "birthday did not round-trip");
    area.remove();
  };
  (async () => {
    const narrow = language === "zh";
    await test({ width: narrow ? 320 : 520, layout: narrow ? "narrow" : "wide", language, dark: narrow });
    for (const dark of [false, true]) for (const width of [320, 520]) {
      await test({ type: "birthday", width, layout: width === 320 ? "narrow" : "wide", language, dark });
    }
    root.textContent = `PASS: packed form, 320px / 520px, ${language}, dark / light, empty / long, overlay position, clipped and scrolled iframe, no reflow, Esc / backdrop / back, solar and lunar yearless birthdays, restore year, native close, draft and save`;
  })().catch((err) => { root.textContent = `FAIL: ${err.message}`; }).finally(() => fetch("/done"));
}

const json = (value) => JSON.stringify(value).replace(/</g, "\\u003c");
// Bound the number of short-lived opaque renderers per browser process.
async function runBrowser(language) {
// Keep the document loading until the last sandbox frame finishes. Virtual time can
// advance past a cross-process iframe's timers before its postMessage is delivered.
let finish;
const done = new Promise((resolve) => { finish = resolve; });
const server = createServer((req, res) => {
  if (req.url === "/wait") {
    const timeout = setTimeout(finish, 15000);
    void done.then(() => { clearTimeout(timeout); res.end(); });
    return;
  }
  if (req.url === "/done") { finish(); res.end(); return; }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(`<!doctype html><style>body{margin:0}section{position:relative;height:620px;background:#eee}nav,.modal{position:absolute;bottom:0;left:0;right:0}nav{height:50px}.scrim{position:absolute;inset:0;background:#0005}.modal{z-index:31;max-height:92%;display:flex;flex-direction:column;overflow:hidden;background:#ccc;padding-bottom:16px;border-radius:28px 28px 0 0}header{padding:14px}.scroll{overflow:auto;padding-bottom:8px}iframe{display:block;width:100%;height:0;border:0}</style><img hidden src="/wait"><main>RUNNING</main><script>const childSource=${json(child.toString())};(${host.toString()})(${json(form)},${json(language)});</script>`);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
try {
  const chrome = spawn(executable, ["--headless", "--no-first-run", "--disable-sync", "--disable-gpu", "--disable-background-timer-throttling", "--enable-logging=stderr", `--user-data-dir=${join(profile, language)}`, "--window-size=900,760", "--dump-dom", `http://127.0.0.1:${server.address().port}`]);
  let out = "", err = "";
  chrome.stdout.on("data", (chunk) => { out += chunk; });
  chrome.stderr.on("data", (chunk) => { err += chunk; });
  const exitCode = await new Promise((resolve, reject) => { chrome.once("error", reject); chrome.once("close", resolve); });
  assert.equal(exitCode, 0, err);
  const result = out.match(/<main>([^<]*)<\/main>/)?.[1] ?? "no browser result";
  assert.match(result, /^PASS:/, `${result}\n${err.slice(-2000)}`);
  console.log(result);
} finally {
  finish();
  server.close();
}
}

try {
  const runs = await Promise.allSettled(["zh", "en"].map(runBrowser));
  for (const run of runs) if (run.status === "rejected") throw run.reason;
} finally {
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
