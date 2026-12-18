/** 面板「全部」打开的对话框：按主页顺序列出所有未归档的日子（含已过与累计）。 */

import "./base.css";
import "./dialog.css";
import {
  type Display,
  type Entry,
  dateStr,
  loadEntries,
  normalizeColor,
  sortedActiveEntries,
  todayStart,
} from "./model";
import { dayUnit, displayCaption, lang, t } from "./i18n";
import { iconEl, normalizeIcon } from "./icons";
import { syncContext } from "./env";
import { el, ntEl } from "./dom";

const app = document.querySelector<HTMLElement>("#app")!;

let entries: Entry[] = [];
let signature: string | null = null;

function daysEl(d: Display): HTMLElement {
  const box = el("span", "days");
  if (!d.number) {
    box.append(el("span", "days-today", t("today")));
    return box;
  }
  box.append(el("b", undefined, d.number), el("span", "days-unit", dayUnit(d.number)));
  return box;
}

function draw() {
  const items = sortedActiveEntries(entries, todayStart());
  if (!items.length) {
    const wrap = el("div", "dialog-page dialog-empty");
    const empty = ntEl("nt-empty");
    empty.setAttribute("icon", "calendar");
    empty.append(el("span", undefined, t("emptyAll")));
    const sub = el("span", undefined, t("emptyAllSub"));
    sub.slot = "sub";
    empty.append(sub);
    wrap.append(empty);
    app.replaceChildren(wrap);
    return;
  }
  const page = el("div", "dialog-page");
  const card = el("div", "dlg-card");
  for (const { entry, display } of items) {
    const row = el("div", "dlg-row");
    row.dataset.color = normalizeColor(entry.color, entry.type);
    const icon = el("span", "dlg-ic");
    icon.setAttribute("aria-hidden", "true");
    icon.append(iconEl(normalizeIcon(entry.icon, entry.type), 16));
    const mid = el("span", "dlg-mid");
    const cap = displayCaption(display);
    mid.append(el("span", "dlg-name", entry.name));
    if (cap) mid.append(el("span", "dlg-cap", cap));
    row.append(icon, mid, daysEl(display));
    row.setAttribute(
      "aria-label",
      [entry.name, cap, display.number ? `${display.number} ${dayUnit(display.number)}` : t("today")].filter(Boolean).join(" "),
    );
    card.append(row);
  }
  page.append(card);
  app.replaceChildren(page);
}

async function reload(force = false) {
  try {
    entries = await loadEntries();
  } catch (err) {
    console.warn("[countdown] 全部列表读取数据失败", err);
    return;
  }
  const sig = `${dateStr(todayStart())}|${lang()}|${JSON.stringify(entries)}`;
  if (!force && sig === signature) return;
  signature = sig;
  draw();
}

let syncTimer = 0;
function scheduleSync(delay: number) {
  if (syncTimer) return;
  syncTimer = window.setTimeout(() => {
    syncTimer = 0;
    if (document.visibilityState !== "hidden") void reload();
  }, delay);
}

syncContext();
nt.on("context", () => {
  syncContext();
  void reload(true);
});
nt.on("data", () => scheduleSync(60));
window.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") scheduleSync(0);
});

void reload(true);
