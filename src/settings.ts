import "./base.css";
import "./settings.css";
import {
  type Entry,
  dateStr,
  loadEntries,
  normalizeColor,
  normalizeEntry,
  normalizeShape,
  pad,
  removeEntry,
  saveEntry,
  sortedActiveEntries,
  todayStart,
} from "./model";
import { formatCardDate, t } from "./i18n";
import { entryDateLabel } from "./entry-date";
import {
  loadPrefs,
  normalizeRemindTime,
  savedCardEnabled,
  savedCardEntry,
  savedPanelHeader,
  savedPanelStyle,
  savedRemindEnabled,
  savedRemindTime,
  savedUseBadge,
  saveCardEnabled,
  saveCardEntry,
  savePanelHeader,
  savePanelStyle,
  saveRemindEnabled,
  saveRemindTime,
  saveUseBadge,
  type PanelStyle,
  PANEL_STYLES,
} from "./prefs";
import { REMIND_MAX, reminderStatus, syncReminders } from "./reminders";
import { CARD_SLOTS, cardStatus, isListCardSlot, syncCards } from "./cards";
import { iconEl, normalizeIcon } from "./icons";
import { syncContext } from "./env";
import { cap, el, ntEl } from "./dom";
import { installNeutralTokens } from "./neutral";

installNeutralTokens();

const app = document.querySelector<HTMLElement>("#app")!;

let entries: Entry[] = [];
/** 上次绘制时的数据签名：数据事件重读后内容没变就不重绘，避免整页重建与滚动/焦点跳动。 */
let entriesSignature: string | null = null;
const selected = new Set<string>();
let busy = false;

/** 删除后的内联撤销条：保存被删条目 6 秒，点「撤销」原样写回。 */
let undoEntries: Entry[] = [];
let undoTimer = 0;
const UNDO_MS = 6000;

let actionError: "unarchiveFailed" | "deleteFailed" | null = null;
let loadFailed = false;

/** 当前页面的选择状态刷新函数，操作中禁用按钮时复用。 */
let selectionSync: (() => void) | null = null;
/** 重绘提醒区块后登记的排程状态刷新函数。 */
let refreshReminderStatus: (() => Promise<void>) | null = null;
/** 重绘卡片区块后登记的卡片状态刷新函数。 */
let refreshCardStatus: (() => Promise<void>) | null = null;

function runSelectionSync() {
  if (selectionSync) selectionSync();
}

function setBusy(value: boolean) {
  busy = value;
  runSelectionSync();
}

function renderErrors() {
  const update = (selector: string, message: string) => {
    const node = app.querySelector<HTMLElement>(selector);
    if (!node) return;
    node.hidden = !message;
    if (node.textContent !== message) node.textContent = message;
  };
  update(".settings-load-error", loadFailed ? t("loadFailed") : "");
  update(".settings-action-error", actionError ? t(actionError) : "");
}

function setActionError(error: typeof actionError) {
  actionError = error;
  renderErrors();
  // 长列表底部的内联提示可能不在当前视口，操作失败时立即给出宿主提示。
  if (error) toast(t(error));
}

/** 宿主提示 / 确认：优先用 nt.ui，缺失时降级。 */
function toast(text: string) {
  try {
    const p = nt.ui?.toast?.(text);
    if (p && typeof p.catch === "function") void p.catch(() => {});
  } catch {}
}

async function confirmDialog(text: string): Promise<boolean> {
  try {
    if (typeof nt.ui?.confirm === "function") return await nt.ui.confirm(text);
  } catch {}
  return window.confirm(text);
}

function reasonOf(err: unknown): string {
  return err instanceof Error && err.message ? err.message : String(err);
}

function typeLabel(e: Entry): string {
  return t(`type${cap(e.type)}`);
}

function metaLine(e: Entry): string {
  return `${typeLabel(e)} · ${entryDateLabel(e)}`;
}

function badgeFor(e: Entry): HTMLElement {
  const badge = el("div", "icon-badge");
  badge.dataset.shape = normalizeShape(e.shape);
  badge.dataset.color = normalizeColor(e.color, e.type);
  badge.setAttribute("aria-hidden", "true");
  badge.append(iconEl(normalizeIcon(e.icon, e.type), 22));
  return badge;
}

/** 未归档在前（复用主页的排序：置顶优先 + 临近优先），归档项排在其后。 */
function ordered(): Entry[] {
  const active = sortedActiveEntries(entries, todayStart()).map((x) => x.entry);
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
  setBusy(true);
  setActionError(null);
  try {
    // 并行写回，条目多时不必逐条等待
    const results = await Promise.allSettled(restore.map((e) => saveEntry(e)));
    const failed = results.filter((r) => r.status === "rejected");
    if (failed.length) {
      for (const r of failed) console.warn("[countdown] 撤销失败", r.reason);
      setActionError("unarchiveFailed");
    }
  } finally {
    setBusy(false);
  }
  await reload();
}

async function unarchive(entry: Entry) {
  if (busy) return;
  setBusy(true);
  setActionError(null);
  try {
    await saveEntry({ ...entry, archived: false });
  } catch (err) {
    console.warn("[countdown] 取消归档失败", err);
    setActionError("unarchiveFailed");
  } finally {
    setBusy(false);
  }
  await reload();
}

async function deleteSelected() {
  if (busy || selected.size === 0) return;
  const targets = entries.filter((e) => selected.has(e.id));
  setBusy(true);
  try {
    if (!await confirmDialog(t("batchDeleteConfirm", { n: targets.length }))) return;
    setActionError(null);
    // 并行删除，批量操作不必逐条等待；单条失败不中断其余项，结束后提示并保留未删掉的条目
    const results = await Promise.allSettled(targets.map((e) => removeEntry(e.id)));
    const removed: Entry[] = [];
    targets.forEach((e, i) => {
      const result = results[i];
      if (result.status === "fulfilled") {
        removed.push({ ...e });
        selected.delete(e.id);
      } else {
        console.warn("[countdown] 批量删除失败", result.reason);
      }
    });
    if (removed.length < targets.length) setActionError("deleteFailed");
    if (removed.length) showUndo(removed);
  } finally {
    setBusy(false);
  }
  await reload();
}

function sectionHead(title: string, count?: number): HTMLElement {
  const head = el("div", "settings-head");
  head.append(el("h2", undefined, title));
  if (count !== undefined) head.append(el("span", "settings-count", String(count)));
  return head;
}

/** 顶部开关：是否使用周岁 / 周年徽章（关闭后按旧版文字方式显示）。 */
function badgeSection(): HTMLElement {
  const section = el("section", "settings-section");
  section.append(sectionHead(t("badgeTitle")));
  const card = el("div", "settings-card");
  const row = el("label", "settings-switch-row");
  const main = el("div", "settings-switch-main");
  main.append(
    el("span", "settings-row-name", t("useBadge")),
    el("span", "settings-row-meta", t("useBadgeSub")),
  );
  // 使用宿主原生开关，确保跟随主题与宿主样式
  const sw = ntEl("nt-switch", "settings-switch") as HTMLInputElement;
  sw.checked = savedUseBadge();
  sw.addEventListener("change", () => saveUseBadge(sw.checked));
  row.append(main, sw);
  card.append(row);
  section.append(card);
  return section;
}

/** 日期提醒：全局总开关、可配置默认提醒时间、当前排程状态（跟随即时同步）。 */
function reminderSection(): HTMLElement {
  const section = el("section", "settings-section");
  section.append(sectionHead(t("remindTitle")));
  section.append(el("p", "settings-sub", t("remindSectionSub")));
  const card = el("div", "settings-card");

  const switchRow = el("label", "settings-switch-row");
  const switchMain = el("div", "settings-switch-main");
  switchMain.append(
    el("span", "settings-row-name", t("remindSwitch")),
    el("span", "settings-row-meta", t("remindSwitchSub")),
  );
  const sw = ntEl("nt-switch", "settings-switch") as HTMLInputElement;
  sw.checked = savedRemindEnabled();
  switchRow.append(switchMain, sw);
  card.append(switchRow);

  const timeRow = el("div", "settings-remind-time-row");
  const timeMain = el("div", "settings-switch-main");
  timeMain.append(
    el("span", "settings-row-name", t("remindTime")),
    el("span", "settings-row-meta", t("remindTimeSub")),
  );
  // 默认提醒时间使用宿主原生时间选择组件（点开是 NextTodo 的时间选择）
  const time = ntEl("nt-time", "settings-remind-time") as HTMLElement & { value: string };
  time.setAttribute("value", savedRemindTime());
  time.setAttribute("aria-label", t("remindTime"));
  timeRow.append(timeMain, time);
  card.append(timeRow);

  const statusWrap = el("div", "settings-remind-status");
  const statusMain = el("p");
  const statusLimit = el("p", "settings-remind-limit");
  statusWrap.append(statusMain, statusLimit);
  card.append(statusWrap);
  section.append(card);

  async function refreshStatus() {
    if (!statusWrap.isConnected) return;
    const st = await reminderStatus();
    if (!statusWrap.isConnected) return;
    let mainText: string;
    if (!st.supported) mainText = t("remindUnsupported");
    else if (!st.enabled) mainText = t("remindStatusOff");
    else if (!st.items.length) mainText = t("remindStatusNone");
    else {
      const next = st.items[0];
      const d = new Date(next.at);
      const when = `${formatCardDate(d, todayStart())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
      mainText = t("remindStatusCount", { n: st.items.length, when, title: next.title });
    }
    statusMain.textContent = mainText;
    const full = st.supported && st.enabled && st.items.length >= REMIND_MAX;
    statusLimit.hidden = !full;
    statusLimit.textContent = full ? t("remindStatusFull") : "";
  }
  refreshReminderStatus = refreshStatus;

  const applyAndSync = async () => {
    await syncReminders();
    await refreshStatus();
  };
  sw.addEventListener("change", () => {
    saveRemindEnabled(sw.checked);
    void applyAndSync();
  });
  time.addEventListener("change", () => {
    const next = normalizeRemindTime(time.value);
    if (next !== time.value) time.value = next;
    saveRemindTime(next);
    void applyAndSync();
  });
  void refreshStatus();
  return section;
}

/** 插件卡片：把最近一个日子发布给系统小组件与其他插件页面显示。 */
function cardSection(): HTMLElement {
  const section = el("section", "settings-section");
  section.append(sectionHead(t("cardSectionTitle")));
  section.append(el("p", "settings-sub", t("cardSectionSub")));
  const card = el("div", "settings-card");

  const switchRow = el("label", "settings-switch-row");
  const switchMain = el("div", "settings-switch-main");
  switchMain.append(
    el("span", "settings-row-name", t("cardSwitch")),
    el("span", "settings-row-meta", t("cardSwitchSub")),
  );
  const sw = ntEl("nt-switch", "settings-switch") as HTMLInputElement;
  sw.checked = savedCardEnabled();
  switchRow.append(switchMain, sw);
  card.append(switchRow);

  // 三张卡片各自配置展示的日子：默认自动对应置顶第 1/2/3 个日子，也可指定某条未归档日子
  const active = () => sortedActiveEntries(entries, todayStart()).map((x) => x.entry);
  const pickedEntry = (slot: number): Entry | undefined => {
    const id = savedCardEntry(slot);
    return id ? entries.find((e) => e.id === id && !e.archived) : undefined;
  };
  const entryValues: HTMLElement[] = [];

  for (let slot = 0; slot < CARD_SLOTS; slot++) {
    const n = slot + 1;
    const entryRow = el("div", "settings-row settings-entry-row");
    entryRow.setAttribute("role", "button");
    entryRow.setAttribute("tabindex", "0");
    const entryMain = el("div", "settings-switch-main");
    entryMain.append(
      el("span", "settings-row-name", t("cardEntryLabel", { n })),
      el("span", "settings-row-meta", t("cardEntryMeta", { n })),
    );
    const entryValue = el("span", "settings-entry-value");
    const entryArrow = el("span", "settings-entry-arrow");
    entryArrow.setAttribute("aria-hidden", "true");
    entryArrow.append(iconEl("chevron-right", 16));
    entryRow.append(entryMain, entryValue, entryArrow);
    card.append(entryRow);
    entryValues.push(entryValue);

    const syncEntryValue = () => {
      const found = pickedEntry(slot);
      entryValue.textContent = found ? found.name : t("cardEntryValueAuto");
    };
    const pickEntry = async () => {
      if (typeof nt.ui?.choose !== "function") return;
      const current = pickedEntry(slot)?.id ?? "";
      const auto = "@auto";
      let picked: string | null = null;
      try {
        picked = await nt.ui.choose(
          [
            { value: auto, label: t("cardEntryAuto", { n }) },
            ...active().map((e) => ({ value: e.id, label: `${e.name} · ${entryDateLabel(e)}` })),
          ],
          { at: entryRow, value: current || auto },
        );
      } catch {
        picked = null;
      }
      if (picked === null) return;
      const next = picked === auto ? "" : picked;
      if (next === savedCardEntry(slot)) return;
      saveCardEntry(slot, next);
      syncEntryValue();
      await syncCards();
      await refreshStatus();
    };
    entryRow.addEventListener("click", () => void pickEntry());
    entryRow.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        void pickEntry();
      }
    });
    if (typeof nt.ui?.choose !== "function") {
      entryRow.setAttribute("aria-disabled", "true");
      entryRow.removeAttribute("tabindex");
    }
    syncEntryValue();
  }

  const status = el("p", "settings-card-status");
  card.append(status);
  section.append(card);

  async function refreshStatus() {
    if (!status.isConnected) return;
    entryValues.forEach((_, slot) => {
      const found = pickedEntry(slot);
      entryValues[slot].textContent = found ? found.name : t("cardEntryValueAuto");
    });
    const st = await cardStatus();
    if (!status.isConnected) return;
    if (!st.supported) {
      status.textContent = t("cardUnsupported");
    } else if (!st.enabled) {
      status.textContent = t("cardStatusOff");
    } else if (st.cards.every((c) => !c)) {
      status.textContent = t("cardStatusNone");
    } else {
      status.textContent = st.cards.map((c, slot) => {
        if (!c) return isListCardSlot(slot) ? t("cardListEmpty") : t("cardSlotEmpty", { n: slot + 1 });
        if (isListCardSlot(slot)) return [c.title, c.text].filter(Boolean).join("\n");
        return [c.title, c.value, c.text?.replace(/\s*\n\s*/g, " · ")]
          .filter(Boolean).join(" · ");
      }).join("\n");
    }
  }
  refreshCardStatus = refreshStatus;

  sw.addEventListener("change", () => {
    saveCardEnabled(sw.checked);
    void syncCards().then(refreshStatus);
  });
  void refreshStatus();
  return section;
}

/** 「接下来」面板：是否显示标题栏，以及显示样式（细线清单 / 胶囊横滑，用宿主原生分段控件）。 */
function panelSection(): HTMLElement {
  const section = el("section", "settings-section");
  section.append(sectionHead(t("panelStyle")));
  section.append(el("p", "settings-sub", t("panelStyleSub")));
  const card = el("div", "settings-card");

  const headerRow = el("label", "settings-switch-row");
  const headerMain = el("div", "settings-switch-main");
  headerMain.append(
    el("span", "settings-row-name", t("panelHeader")),
    el("span", "settings-row-meta", t("panelHeaderSub")),
  );
  const sw = ntEl("nt-switch", "settings-switch") as HTMLInputElement;
  sw.checked = savedPanelHeader();
  sw.addEventListener("change", () => savePanelHeader(sw.checked));
  headerRow.append(headerMain, sw);
  card.append(headerRow);

  const styleRow = el("div", "settings-panel-card");
  const seg = ntEl("nt-segmented", "panel-style-seg") as HTMLElement & { value: string };
  seg.setAttribute("aria-label", t("panelStyle"));
  for (const value of PANEL_STYLES) {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = t(value === "pills" ? "panelStylePills" : "panelStyleList");
    seg.append(opt);
  }
  seg.setAttribute("value", savedPanelStyle());
  seg.addEventListener("change", () => savePanelStyle(seg.value as PanelStyle));
  styleRow.append(seg);
  card.append(styleRow);
  section.append(card);
  return section;
}

/** 备份与恢复：导出全部日子为 JSON，或从 JSON 备份导入（接口 1.2 nt.files，旧宿主降级为浏览器下载/选择文件）。 */
function pickFileFallback(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", () => resolve(input.files ? [...input.files] : []));
    input.click();
  });
}

function downloadFallback(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportBackup() {
  if (busy) return;
  setBusy(true);
  try {
    const all = await loadEntries();
    const payload = {
      app: "nexttodo-countdown",
      version: 1,
      exportedAt: new Date().toISOString(),
      entries: all,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const name = `countdown-backup-${dateStr(todayStart())}.json`;
    if (typeof nt.files?.save === "function") await nt.files.save(blob, name);
    else downloadFallback(blob, name);
    toast(t("exportDone"));
  } catch (err) {
    console.warn("[countdown] 导出备份失败", err);
    toast(t("exportFailed", { reason: reasonOf(err) }));
  } finally {
    setBusy(false);
  }
}

async function importBackup() {
  if (busy) return;
  setBusy(true);
  try {
    const files =
      typeof nt.files?.open === "function"
        ? await nt.files.open({ accept: ".json,application/json" })
        : await pickFileFallback();
    if (!files.length) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(await files[0].text());
    } catch {
      toast(t("importInvalid"));
      return;
    }
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && Array.isArray((parsed as { entries?: unknown }).entries)
        ? (parsed as { entries: unknown[] }).entries
        : null;
    if (!list) {
      toast(t("importInvalid"));
      return;
    }
    const incoming = list.map((raw) => normalizeEntry(raw)).filter((e): e is Entry => e !== null);
    if (!incoming.length) {
      toast(t("importInvalid"));
      return;
    }
    const ok = await confirmDialog(t("importConfirm", { n: incoming.length }));
    if (!ok) return;
    const results = await Promise.allSettled(incoming.map((e) => saveEntry(e)));
    const failed = results.filter((r) => r.status === "rejected").length;
    await reload();
    if (failed) toast(t("importFailed", { reason: `${failed}` }));
    else toast(t("importDone", { n: incoming.length }));
  } catch (err) {
    console.warn("[countdown] 导入备份失败", err);
    toast(t("importFailed", { reason: reasonOf(err) }));
  } finally {
    setBusy(false);
  }
}

function backupSection(): HTMLElement {
  const section = el("section", "settings-section");
  section.append(sectionHead(t("backupTitle")));
  section.append(el("p", "settings-sub", t("backupSub")));
  const card = el("div", "settings-card");
  const item = (iconName: string, label: string, run: () => void) => {
    // 用可交互的行容器而非原生 button，避免宿主对 button 的全局样式在移动端打乱排版
    const row = el("div", "settings-row settings-action-row");
    row.setAttribute("role", "button");
    row.setAttribute("tabindex", "0");
    row.addEventListener("click", run);
    row.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        run();
      }
    });
    const icon = el("span", "settings-action-icon");
    icon.setAttribute("aria-hidden", "true");
    icon.append(iconEl(iconName, 20));
    const main = el("span", "settings-row-main");
    main.append(el("span", "settings-row-name", label));
    const arrow = el("span", "settings-action-arrow");
    arrow.setAttribute("aria-hidden", "true");
    arrow.append(iconEl("chevron-right", 18));
    row.append(icon, main, arrow);
    return row;
  };
  card.append(item("download", t("exportBackup"), () => void exportBackup()));
  card.append(item("upload", t("importBackup"), () => void importBackup()));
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
    for (const [id, box] of boxes) {
      box.checked = selected.has(id);
      box.disabled = busy;
    }
    selectedText.textContent = t("selectedCount", { n: selected.size });
    selectAllBtn.disabled = busy;
    selectAllBtn.textContent = allSelected() ? t("clearAll") : t("selectAll");
    bar.hidden = selected.size === 0;
    barText.textContent = t("selectedCount", { n: selected.size });
    delBtn.disabled = busy || selected.size === 0;
    delBtn.textContent = t("deleteSelected", { n: selected.size });
  }
  selectionSync = syncSelection;

  return section;
}

function draw() {
  selectionSync = null;
  refreshReminderStatus = null;
  refreshCardStatus = null;
  const scrollY = window.scrollY;
  const page = el("div", "settings-page");
  page.append(panelSection());
  page.append(cardSection());
  page.append(reminderSection());
  page.append(badgeSection());
  page.append(backupSection());
  page.append(archiveSection());
  page.append(batchSection());

  for (const kind of ["load", "action"]) {
    const err = el("p", `settings-error settings-${kind}-error`);
    err.setAttribute("role", "alert");
    err.hidden = true;
    page.append(err);
  }

  page.append(el("div", "undo-host"));
  app.replaceChildren(page);
  // 数据刷新重绘后保持原来的滚动位置（条目变少时浏览器会自动夹紧）
  if (scrollY > 0) window.scrollTo(0, scrollY);
  renderErrors();
  renderUndo();
  runSelectionSync();
}

async function reload(): Promise<boolean> {
  try {
    entries = await loadEntries();
    loadFailed = false;
  } catch (err) {
    console.warn("[countdown] 设置页读取数据失败，稍后重试", err);
    loadFailed = true;
    if (!app.firstElementChild) draw();
    else renderErrors();
    return false;
  }
  // 数据变化后清掉已经不存在的选择
  const ids = new Set(entries.map((e) => e.id));
  for (const id of [...selected]) if (!ids.has(id)) selected.delete(id);
  const sig = `${dateStr(todayStart())}|${JSON.stringify(entries)}`;
  if (sig !== entriesSignature) {
    entriesSignature = sig;
    draw();
  } else {
    renderErrors();
  }
  // 条目变化（删除 / 归档 / 导入）后重排提醒，并刷新区块里的排程状态
  void syncReminders().then(() => {
    if (refreshReminderStatus) return refreshReminderStatus();
  });
  void syncCards().then(() => {
    if (refreshCardStatus) return refreshCardStatus();
  });
  return true;
}

async function start(attempt = 0) {
  await loadPrefs();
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
