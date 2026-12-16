import "./base.css";
import "./settings.css";
import {
  type Entry,
  cardDisplayOf,
  dateStr,
  loadEntries,
  normalizeColor,
  normalizeShape,
  parseDate,
  removeEntry,
  saveEntry,
  todayStart,
} from "./model";
import { formatShortDate, t } from "./i18n";
import { iconEl, normalizeIcon } from "./icons";
import { syncContext } from "./env";
import { cap, el, ntEl } from "./dom";
import { normalizeTime } from "./time";
import { canNotify, notifyEnabled, notifyTime, saveNotifyEnabled, saveNotifyTime, scheduleNotifySync, syncNotifications } from "./notify";

const app = document.querySelector<HTMLElement>("#app")!;

/** 通知总开关的当前值，启动时从存储读取；网页版不支持时只显示说明。 */
let notifyOn = false;
/** 全局提醒时刻（HH:MM），启动时从存储读取。 */
let notifyTimeValue = "09:00";

let entries: Entry[] = [];
/** 上次绘制时的数据签名：数据事件重读后内容没变就不重绘，避免整页重建与滚动/焦点跳动。 */
let entriesSignature: string | null = null;
const selected = new Set<string>();
let busy = false;

/** 删除后的内联撤销条：保存被删条目 6 秒，点「撤销」原样写回。 */
let undoEntries: Entry[] = [];
let undoTimer = 0;
const UNDO_MS = 6000;

let actionError = "";
let loadFailed = false;

/** 当前页面的选择状态刷新函数，操作中禁用按钮时复用。 */
let selectionSync: (() => void) | null = null;

function runSelectionSync() {
  if (selectionSync) selectionSync();
}

function typeLabel(e: Entry): string {
  return t(`type${cap(e.type)}`);
}

function metaLine(e: Entry): string {
  return `${typeLabel(e)} · ${formatShortDate(parseDate(e.date))}`;
}

function badgeFor(e: Entry): HTMLElement {
  const badge = el("div", "icon-badge");
  badge.dataset.shape = normalizeShape(e.shape);
  badge.dataset.color = normalizeColor(e.color, e.type);
  badge.setAttribute("aria-hidden", "true");
  badge.append(iconEl(normalizeIcon(e.icon, e.type), 22));
  return badge;
}

/** 未归档在前（与主页一致：置顶优先 + 临近优先），归档项排在其后。 */
function ordered(): Entry[] {
  const today = todayStart();
  const active = entries
    .filter((e) => !e.archived)
    .map((e) => ({ e, d: cardDisplayOf(e, today) }))
    .sort((a, b) => {
      const ap = a.e.pinned;
      const bp = b.e.pinned;
      if (ap !== bp) return ap ? -1 : 1;
      if (a.d.sortValue !== b.d.sortValue) return a.d.sortValue - b.d.sortValue;
      return a.e.order - b.e.order;
    })
    .map((x) => x.e);
  return [...active, ...entries.filter((e) => e.archived)];
}

function clearUndoTimer() {
  if (undoTimer) window.clearTimeout(undoTimer);
  undoTimer = 0;
}

function showUndo(removed: Entry[]) {
  clearUndoTimer();
  undoEntries = removed.map((e) => ({ ...e }));
  undoTimer = window.setTimeout(() => {
    undoTimer = 0;
    undoEntries = [];
    renderUndo();
  }, UNDO_MS);
  renderUndo();
}

function renderUndo() {
  const host = app.querySelector<HTMLElement>(".undo-host");
  if (!host) return;
  host.replaceChildren();
  if (!undoEntries.length) return;
  const bar = el("div", "undo-bar");
  bar.setAttribute("role", "status");
  bar.setAttribute("aria-live", "polite");
  bar.append(el("span", "undo-text", t(undoEntries.length === 1 ? "deletedManyOne" : "deletedMany", { n: undoEntries.length })));
  const btn = el("button", "undo-btn");
  btn.type = "button";
  btn.textContent = t("undo");
  btn.addEventListener("click", () => void undoDelete());
  bar.append(btn);
  host.append(bar);
}

async function undoDelete() {
  if (busy || !undoEntries.length) return;
  const restore = undoEntries.slice();
  clearUndoTimer();
  undoEntries = [];
  renderUndo();
  busy = true;
  actionError = "";
  runSelectionSync();
  // 并行写回，条目多时不必逐条等待
  const results = await Promise.allSettled(restore.map((e) => saveEntry(e)));
  for (const r of results) {
    if (r.status === "rejected") {
      console.warn("[countdown] 撤销失败", r.reason);
      actionError = t("unarchiveFailed");
    }
  }
  busy = false;
  await reload();
}

async function unarchive(entry: Entry) {
  if (busy) return;
  busy = true;
  actionError = "";
  try {
    await saveEntry({ ...entry, archived: false });
  } catch (err) {
    console.warn("[countdown] 取消归档失败", err);
    actionError = t("unarchiveFailed");
  }
  busy = false;
  await reload();
}

async function deleteSelected() {
  if (busy || selected.size === 0) return;
  busy = true;
  actionError = "";
  runSelectionSync();
  const targets = entries.filter((e) => selected.has(e.id));
  // 并行删除，批量操作不必逐条等待；单条失败不中断其余项，结束后提示并保留未删掉的条目
  const results = await Promise.allSettled(targets.map((e) => removeEntry(e.id)));
  const removed: Entry[] = [];
  targets.forEach((e, i) => {
    if (results[i].status === "fulfilled") {
      removed.push({ ...e });
      selected.delete(e.id);
    } else {
      console.warn("[countdown] 批量删除失败", (results[i] as PromiseRejectedResult).reason);
    }
  });
  busy = false;
  if (removed.length < targets.length) actionError = t("deleteFailed");
  if (removed.length) showUndo(removed);
  await reload();
}

function sectionHead(title: string, count?: number): HTMLElement {
  const head = el("div", "settings-head");
  head.append(el("h2", undefined, title));
  if (count !== undefined) head.append(el("span", "settings-count", String(count)));
  return head;
}

/** 通知总开关：每个条目的提醒时机在表单里设置，这里只控制是否真的发送。 */
function notifySection(): HTMLElement {
  const section = el("section", "settings-section");
  section.append(sectionHead(t("notifyTitle")));
  section.append(el("p", "settings-sub", t("notifySub")));
  if (!canNotify()) {
    section.append(el("p", "settings-sub", t("notifyUnsupported")));
    return section;
  }
  const card = el("div", "settings-card settings-switch-card");
  const row = el("label", "settings-switch-row");
  row.append(el("span", "settings-switch-main", t("notifySwitch")));
  const sw = ntEl("nt-switch", "settings-switch") as HTMLInputElement;
  sw.checked = notifyOn;
  sw.addEventListener("change", () => {
    const on = sw.checked;
    void saveNotifyEnabled(on)
      .then(() => {
        notifyOn = on;
        return syncNotifications();
      })
      .catch((err) => console.warn("[countdown] 保存通知开关失败", err));
  });
  row.append(sw);
  card.append(row);

  // 全局提醒时刻：系统原生时间输入框，点开由系统弹选择器，改完即时保存并重排所有提醒
  const timeRow = el("label", "settings-switch-row settings-time-row");
  timeRow.append(el("span", "settings-switch-main", t("notifyTime")));
  const timeInput = el("input", "notify-time-input") as HTMLInputElement;
  timeInput.type = "time";
  timeInput.value = notifyTimeValue;
  timeInput.setAttribute("aria-label", t("notifyTime"));
  // 与列表卡片的 quiet-focus 同款：指针点开选择器期间不画焦点框；真正失焦后恢复，
  // 之后用户用键盘主动聚焦仍能看到焦点框，保留可访问性。这样「取消 / 点外部」也不会残留选中框。
  const quiet = () => {
    timeInput.classList.add("quiet-focus");
    window.requestAnimationFrame(() => timeInput.blur());
  };
  timeInput.addEventListener("pointerdown", quiet);
  timeInput.addEventListener("blur", () => timeInput.classList.remove("quiet-focus"));
  timeInput.addEventListener("change", () => {
    const value = normalizeTime(notifyTimeValue);
    // 原生「清除」会把 value 置空：回退到当前值并写回显示，避免界面被清空而存储仍是旧值。
    const next = normalizeTime(timeInput.value || value);
    timeInput.value = next;
    quiet();
    if (next === value) return;
    void saveNotifyTime(next)
      .then(() => {
        notifyTimeValue = next;
        return syncNotifications();
      })
      .catch((err) => {
        timeInput.value = value;
        console.warn("[countdown] 保存提醒时间失败", err);
      });
  });
  timeRow.append(timeInput);
  card.append(timeRow);
  section.append(card);
  return section;
}

function archiveSection(): HTMLElement {
  const section = el("section", "settings-section");
  const archived = entries.filter((e) => e.archived);
  section.append(sectionHead(t("archive"), archived.length));
  section.append(el("p", "settings-sub", t("archiveSectionSub")));

  if (!archived.length) {
    const card = el("div", "settings-card settings-empty");
    const empty = ntEl("nt-empty");
    empty.setAttribute("icon", "calendar");
    empty.append(el("span", undefined, t("emptyArchived")));
    card.append(empty);
    section.append(card);
    return section;
  }

  const card = el("div", "settings-card");
  for (const entry of archived) {
    const row = el("div", "settings-row");
    row.dataset.id = entry.id;
    const main = el("div", "settings-row-main");
    main.append(el("div", "settings-row-name", entry.name), el("div", "settings-row-meta", metaLine(entry)));
    const restore = ntEl("nt-button", "restore-btn");
    restore.setAttribute("variant", "text");
    restore.textContent = t("unarchive");
    restore.addEventListener("click", () => void unarchive(entry));
    row.append(badgeFor(entry), main, restore);
    card.append(row);
  }
  section.append(card);
  return section;
}

function batchSection(): HTMLElement {
  const section = el("section", "settings-section");
  section.append(sectionHead(t("batchTitle")));
  section.append(el("p", "settings-sub", t("batchSub")));

  if (!entries.length) {
    const card = el("div", "settings-card settings-empty");
    const empty = ntEl("nt-empty");
    empty.setAttribute("icon", "calendar");
    empty.append(el("span", undefined, t("emptyAll")));
    const sub = el("span", undefined, t("emptyAllSub"));
    sub.slot = "sub";
    empty.append(sub);
    card.append(empty);
    section.append(card);
    return section;
  }

  const toolbar = el("div", "settings-toolbar");
  const selectAllBtn = el("button", "settings-link");
  selectAllBtn.type = "button";
  const selectedText = el("span", "settings-selected");
  toolbar.append(selectAllBtn, selectedText);
  section.append(toolbar);

  const card = el("div", "settings-card pick-list");
  const boxes = new Map<string, HTMLInputElement>();
  for (const entry of ordered()) {
    const row = el("label", "pick-row");
    row.dataset.id = entry.id;
    const box = el("input", "pick-box") as HTMLInputElement;
    box.type = "checkbox";
    box.checked = selected.has(entry.id);
    box.addEventListener("change", () => {
      if (box.checked) selected.add(entry.id);
      else selected.delete(entry.id);
      syncSelection();
    });
    boxes.set(entry.id, box);

    const main = el("span", "settings-row-main");
    const meta = el("span", "settings-row-meta");
    meta.append(el("span", "settings-row-meta-text", metaLine(entry)));
    if (entry.archived) meta.append(el("span", "settings-tag", t("archived")));
    else if (entry.pinned) meta.append(el("span", "settings-tag", t("pinned")));
    main.append(el("span", "settings-row-name", entry.name), meta);
    row.append(box, badgeFor(entry), main);
    card.append(row);
  }
  section.append(card);

  // 选中后出现的底部吸底操作条：长列表里不用滚到底也能直接删除
  const bar = el("div", "batch-bar");
  bar.hidden = true;
  const barInner = el("div", "batch-bar-inner");
  const barText = el("span", "batch-bar-text");
  const delBtn = el("button", "batch-delete-btn");
  delBtn.type = "button";
  delBtn.addEventListener("click", () => void deleteSelected());
  barInner.append(barText, delBtn);
  bar.append(barInner);
  section.append(bar);

  const allSelected = () => entries.length > 0 && selected.size === entries.length;

  selectAllBtn.addEventListener("click", () => {
    if (allSelected()) selected.clear();
    else for (const e of entries) selected.add(e.id);
    syncSelection();
  });

  function syncSelection() {
    for (const [id, box] of boxes) box.checked = selected.has(id);
    selectedText.textContent = t("selectedCount", { n: selected.size });
    selectAllBtn.textContent = allSelected() ? t("clearAll") : t("selectAll");
    bar.hidden = selected.size === 0;
    barText.textContent = t("selectedCount", { n: selected.size });
    delBtn.disabled = busy || selected.size === 0;
    delBtn.textContent = t("deleteSelected", { n: selected.size });
  }
  selectionSync = syncSelection;
  syncSelection();

  return section;
}

function draw() {
  selectionSync = null;
  const scrollY = window.scrollY;
  const page = el("div", "settings-page");
  page.append(el("h1", "settings-title", t("settingsTitle")));
  page.append(notifySection());
  page.append(archiveSection());
  page.append(batchSection());

  const message = loadFailed ? t("loadFailed") : actionError;
  if (message) {
    const err = el("p", "settings-error", message);
    err.setAttribute("role", "alert");
    page.append(err);
  }

  page.append(el("div", "undo-host"));
  app.replaceChildren(page);
  // 数据刷新重绘后保持原来的滚动位置（条目变少时浏览器会自动夹紧）
  if (scrollY > 0) window.scrollTo(0, scrollY);
  renderUndo();
  runSelectionSync();
}

async function reload(): Promise<boolean> {
  const wasFailed = loadFailed;
  try {
    entries = await loadEntries();
    loadFailed = false;
  } catch (err) {
    console.warn("[countdown] 设置页读取数据失败，稍后重试", err);
    loadFailed = true;
    entriesSignature = null;
    draw();
    return false;
  }
  // 数据变化后清掉已经不存在的选择
  const ids = new Set(entries.map((e) => e.id));
  for (const id of [...selected]) if (!ids.has(id)) selected.delete(id);
  const sig = `${dateStr(todayStart())}|${JSON.stringify(entries)}`;
  if (wasFailed || sig !== entriesSignature) {
    entriesSignature = sig;
    draw();
  }
  // 条目增删、归档变化后也要更新通知排程
  scheduleNotifySync(600);
  return true;
}

async function start(attempt = 0) {
  [notifyOn, notifyTimeValue] = await Promise.all([notifyEnabled(), notifyTime()]);
  const ok = await reload();
  if (!ok && attempt < 2) {
    window.setTimeout(() => void start(attempt + 1), 400);
  }
}

/** 合并回前台、重新获得焦点与存储数据事件的同步，避免连续多次读取整库。 */
let syncTimer = 0;
function scheduleSync(delay: number) {
  if (syncTimer) return;
  syncTimer = window.setTimeout(() => {
    syncTimer = 0;
    if (!busy && document.visibilityState !== "hidden") void reload();
  }, delay);
}
syncContext();
nt.on("context", () => {
  syncContext();
  draw();
});
nt.on("data", () => scheduleSync(80));
window.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") scheduleSync(0);
});
window.addEventListener("focus", () => {
  if (busy || document.visibilityState === "hidden") return;
  scheduleSync(150);
});

void start();
