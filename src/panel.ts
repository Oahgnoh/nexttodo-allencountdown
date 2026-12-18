/** 「接下来」顶部的面板：只列即将到来的 3 个日子，样式可选细线清单或胶囊横滑。 */

import "./base.css";
import "./panel.css";
import {
  type Display,
  type Entry,
  dateStr,
  loadEntries,
  normalizeColor,
  todayStart,
  upcomingEntries,
} from "./model";
import { dayUnit, displayCaption, lang, t } from "./i18n";
import { daysEl } from "./days";
import { iconEl, normalizeIcon } from "./icons";
import { syncContext } from "./env";
import { el } from "./dom";
import { loadPrefs, savedCustomOrder, savedPanelStyle, savedSort } from "./prefs";
import { installNeutralTokens } from "./neutral";

installNeutralTokens();

const app = document.querySelector<HTMLElement>("#app")!;
/** 面板最多展示的临近日子数。 */
const LIMIT = 3;

let entries: Entry[] = [];
let signature: string | null = null;


function header(): HTMLElement {
  const head = el("div", "panel-head");
  const title = el("div", "panel-title");
  const icon = el("span", "panel-title-icon");
  icon.setAttribute("aria-hidden", "true");
  icon.append(iconEl("hourglass", 13));
  title.append(icon, el("span", undefined, t("panelTitle")));
  head.append(title);

  // 旧宿主没有对话框接口时不显示「全部」，避免出现点了没反应的入口
  if (typeof nt.ui?.dialog === "function") {
    const all = el("button", "panel-all");
    all.type = "button";
    all.append(document.createTextNode(t("panelAll")), iconEl("chevron-right", 13));
    all.addEventListener("click", () => {
      try {
        const p = nt.ui.dialog("all", { title: t("panelTitle") });
        if (p && typeof p.catch === "function") void p.catch(() => {});
      } catch {}
    });
    head.append(all);
  }
  return head;
}

/** 细线清单：无卡片，发丝线分隔。 */
function listView(items: { entry: Entry; display: Display }[]): HTMLElement {
  const wrap = el("div", "pf-list");
  for (const { entry, display } of items) {
    const row = el("div", "pf-row");
    row.dataset.color = normalizeColor(entry.color, entry.type);
    const icon = el("span", "pf-ic");
    icon.setAttribute("aria-hidden", "true");
    icon.append(iconEl(normalizeIcon(entry.icon, entry.type), 15));
    const cap = displayCaption(display);
    row.append(icon, el("span", "pf-name", entry.name));
    if (cap) row.append(el("span", "pf-cap", cap));
    row.append(daysEl(display));
    row.setAttribute(
      "aria-label",
      [entry.name, cap, display.number ? `${display.number} ${dayUnit(display.number)}` : t("today")].filter(Boolean).join(" "),
    );
    wrap.append(row);
  }
  return wrap;
}

/** 胶囊横滑：浅色胶囊一行，可横向滚动。 */
function pillsView(items: { entry: Entry; display: Display }[]): HTMLElement {
  const row = el("div", "ph-row");
  for (const { entry, display } of items) {
    const pill = el("span", "ph-pill");
    pill.dataset.color = normalizeColor(entry.color, entry.type);
    pill.append(iconEl(normalizeIcon(entry.icon, entry.type), 13), el("span", "ph-name", entry.name));
    if (display.number) {
      const num = el("span", "ph-num");
      num.append(el("b", undefined, display.number), el("span", "ph-unit", dayUnit(display.number)));
      pill.append(num);
    } else {
      pill.append(el("span", "ph-today", t("today")));
    }
    pill.setAttribute(
      "aria-label",
      [entry.name, display.number ? `${display.number} ${dayUnit(display.number)}` : t("today")].join(" "),
    );
    row.append(pill);
  }
  return row;
}

/** 横滑两端渐隐：只在还有内容可滑的那一侧渐隐，滑到头时该侧恢复清晰。 */
function syncPillsFade() {
  const row = app.querySelector<HTMLElement>(".ph-row");
  if (!row) return;
  const max = row.scrollWidth - row.clientWidth;
  row.classList.toggle("fade-end", max > 1 && row.scrollLeft < max - 1);
  row.classList.toggle("fade-start", row.scrollLeft > 1);
}

function draw() {
  const items = upcomingEntries(entries, todayStart(), LIMIT, savedSort(), savedCustomOrder());
  if (!items.length) {
    // 没有即将到来的日子时整块隐藏，宿主按内容高度会让面板完全收起
    document.documentElement.style.display = "none";
    app.replaceChildren();
    return;
  }
  document.documentElement.style.display = "";
  const page = el("div", "panel-page");
  page.append(header());
  if (savedPanelStyle() === "pills") {
    const row = pillsView(items);
    row.addEventListener("scroll", syncPillsFade, { passive: true });
    page.append(row);
  } else {
    page.append(listView(items));
  }
  app.replaceChildren(page);
  syncPillsFade();
}

async function reload(force = false) {
  try {
    // 每次刷新都重读偏好：主页里切换排序后，面板随之按同一顺序展示
    await loadPrefs();
    entries = await loadEntries();
  } catch (err) {
    console.warn("[countdown] 面板读取数据失败", err);
    return;
  }
  const sig = `${dateStr(todayStart())}|${lang()}|${savedPanelStyle()}|${savedSort()}|${savedCustomOrder().join(",")}|${JSON.stringify(entries)}`;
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

async function start() {
  await loadPrefs();
  await reload(true);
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
window.addEventListener("focus", () => scheduleSync(120));
window.addEventListener("resize", syncPillsFade);

void start();
