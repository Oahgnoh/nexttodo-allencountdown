/** 快捷入口（API 1.10）：不打开 NextTodo 就能快速新建一条倒数日 / 纪念日。
 *  视觉沿用新建表单的 host-form / hero / fields / dialog-actions，字段保持精简。
 *  Android 上本窗口运行时插件后台可能不在，所以写入与卡片同步都在这里等返回后再关闭窗口。 */

import "./base.css";
import "./entry-shared.css";
import "./form.css";
import "./quick.css";
import {
  type Entry,
  type EntryType,
  ageOf,
  cardDisplayOf,
  dateStr,
  defaultColor,
  defaultIcon,
  isValidDate,
  loadEntries,
  parseDate,
  saveEntry,
  todayStart,
} from "./model";
import { formatFormDate, previewText, t } from "./i18n";
import { iconEl } from "./icons";
import { syncContext } from "./env";
import { el, ntEl } from "./dom";
import { installNeutralTokens } from "./neutral";
import { syncCards } from "./cards";

installNeutralTokens();
document.documentElement.classList.add("host-form");
syncContext();
nt.on("context", () => {
  syncContext();
  applyTexts();
});

let type: EntryType = "countdown";
let date = dateStr(todayStart());
let busy = false;

// 与 entry-form.html 相同的宿主表单骨架：标题、遮罩和关闭按钮由宿主绘制
const sheet = el("section", "host-form-content");
const body = el("div");
const page = el("div", "edit-page");
sheet.append(body);
body.append(page);

// ---- 顶部：图标徽章 + 大号名称输入 + 实时摘要（同新建表单） ----
const hero = el("div", "hero");
const iconTrigger = el("button", "icon-trigger");
iconTrigger.type = "button";
const preview = el("span", "preview-icon");
preview.setAttribute("aria-hidden", "true");
const caret = el("span", "icon-caret");
caret.setAttribute("aria-hidden", "true");
caret.append(iconEl("chevron-down", 12));
iconTrigger.append(preview, caret);

const heroMain = el("div", "hero-main");
// 可自动增高的文本域，长名称自动换行，与新建表单一致
const nameInput = el("textarea", "name-input") as HTMLTextAreaElement;
nameInput.rows = 1;
nameInput.maxLength = 60;
nameInput.placeholder = t("namePlaceholder");
nameInput.autocomplete = "off";
nameInput.setAttribute("aria-label", t("quickName"));
const syncNameHeight = () => {
  nameInput.style.height = "auto";
  nameInput.style.height = `${Math.min(nameInput.scrollHeight, 124)}px`;
  nameInput.style.overflowY = nameInput.scrollHeight > 124 ? "auto" : "hidden";
};
const summary = el("div", "hero-summary");
summary.setAttribute("aria-live", "polite");
heroMain.append(nameInput, summary);
hero.append(iconTrigger, heroMain);
page.append(hero);

const errName = el("div", "form-error");
errName.setAttribute("role", "alert");
errName.hidden = true;
page.append(errName);

// ---- 字段行：NextTodo 原生 nt-row，与新建表单同款分隔线与图标 ----
const fields = el("div", "fields");

const typeRow = ntEl("nt-row", "field-row q-kind-row");
typeRow.setAttribute("clickable", "");
typeRow.setAttribute("chevron", "");
const typeMain = el("span", "field-main");
const typeIcon = el("span", "field-icon");
typeIcon.append(iconEl("arrow-up-down", 20));
const typeLabel = el("span", "field-label", t("quickType"));
typeMain.append(typeIcon, typeLabel);
const typeValue = el("span", "field-value");
typeValue.slot = "end";
typeRow.append(typeMain, typeValue);

const dateRow = ntEl("nt-row", "field-row q-date-row");
dateRow.setAttribute("clickable", "");
dateRow.setAttribute("chevron", "");
dateRow.setAttribute("aria-haspopup", "dialog");
const dateMain = el("span", "field-main");
const dateIcon = el("span", "field-icon");
dateIcon.append(iconEl("calendar", 20));
const dateLabel = el("span", "field-label", t("quickDate"));
dateMain.append(dateIcon, dateLabel);
const dateValue = el("span", "field-value");
dateValue.slot = "end";
dateRow.append(dateMain, dateValue);
fields.append(typeRow, dateRow);
page.append(fields);

// ---- 日期快捷芯片：沿用新建表单提醒芯片的样式 ----
const chips = el("div", "remind-choices q-chips");
const chipToday = el("button", "remind-choice");
const chipTomorrow = el("button", "remind-choice");
const chipNextWeek = el("button", "remind-choice");
chipToday.type = chipTomorrow.type = chipNextWeek.type = "button";
chips.append(chipToday, chipTomorrow, chipNextWeek);
page.append(chips);

const errDate = el("div", "form-error");
errDate.setAttribute("role", "alert");
errDate.hidden = true;
page.append(errDate);

// ---- 操作按钮：取消靠左、保存靠右，同新建表单 ----
const actions = el("div", "dialog-actions");
const cancelButton = ntEl("nt-button", "d-cancel");
cancelButton.setAttribute("variant", "text");
cancelButton.textContent = t("cancel");
cancelButton.addEventListener("click", () => void nt.ui.close());
const saveButton = ntEl("nt-button", "d-save");
actions.append(cancelButton, saveButton);
page.append(actions);

document.body.append(sheet);
syncNameHeight();

function applyTexts(): void {
  nameInput.placeholder = t("namePlaceholder");
  nameInput.setAttribute("aria-label", t("quickName"));
  typeLabel.textContent = t("quickType");
  dateLabel.textContent = t("quickDate");
  dateRow.setAttribute("aria-label", t("quickDate"));
  chipToday.textContent = t("quickToday");
  chipTomorrow.textContent = t("quickTomorrow");
  chipNextWeek.textContent = t("quickNextWeek");
  cancelButton.textContent = t("cancel");
  saveButton.textContent = t("quickSave");
  iconTrigger.setAttribute("aria-label", t("quickType"));
  updateSummary();
}

function setType(next: EntryType): void {
  type = next;
  const draft = draftOf();
  preview.dataset.color = draft.color;
  preview.dataset.shape = draft.shape;
  preview.replaceChildren(iconEl(draft.icon, 28));
  typeValue.textContent = t(type === "anniversary" ? "typeAnniversary" : "typeCountdown");
  updateSummary();
}

function showError(node: HTMLElement, message: string): void {
  node.textContent = message;
  node.hidden = !message;
}

function clearErrors(): void {
  showError(errName, "");
  showError(errDate, "");
  nameInput.removeAttribute("aria-invalid");
}

function draftOf(): Entry {
  return {
    id: "preview",
    type,
    icon: defaultIcon(type),
    color: defaultColor(type),
    shape: "circle",
    name: nameInput.value.trim(),
    note: "",
    date,
    repeat: type === "anniversary" ? "yearly" : "none",
    timing: "up",
    startDayOne: false,
    pinned: false,
    archived: false,
    badge: "porcelain",
    lunar: null,
    remind: [0],
    order: 0,
    createdAt: 0,
  };
}

/** 表单顶部的实时摘要，与新建表单的 summaryOf 完全同一套文案。 */
function updateSummary(): void {
  dateValue.textContent = isValidDate(date) ? formatFormDate(parseDate(date)) : "";
  if (!isValidDate(date)) {
    summary.textContent = "";
    return;
  }
  const draft = draftOf();
  const today = todayStart();
  const d = cardDisplayOf(draft, today);
  let main: string;
  if (!d.number) main = t("previewToday");
  else if (d.captionKey === "elapsed") main = previewText("Passed", Number(d.number));
  else if (d.captionKey === "accumulated" || d.captionKey === "years") main = previewText("Since", Number(d.number));
  else main = previewText("Until", Number(d.number));
  const parts = [main];
  if (d.captionKey === "years") parts.push(t("years", { n: d.captionArg ?? 0 }));
  if (d.captionKey === "toYears") parts.push(t("toYears", { n: d.captionArg ?? 0 }));
  const age = ageOf(draft, today);
  if (age !== null) parts.push(t("yearsOld", { n: age }));
  summary.textContent = `${parts.join(" · ")} · ${formatFormDate(d.target)}`;

  const todayStr = dateStr(today);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const nextWeek = new Date(today);
  nextWeek.setDate(nextWeek.getDate() + 7);
  for (const [chip, target] of [
    [chipToday, todayStr],
    [chipTomorrow, dateStr(tomorrow)],
    [chipNextWeek, dateStr(nextWeek)],
  ] as const) {
    const on = date === target;
    chip.classList.toggle("selected", on);
    chip.setAttribute("aria-pressed", String(on));
  }
}

function setDate(next: string): void {
  date = next;
  clearErrors();
  updateSummary();
}

function setDateOffset(offsetDays: number): void {
  const d = todayStart();
  d.setDate(d.getDate() + offsetDays);
  setDate(dateStr(d));
}

nameInput.addEventListener("input", () => {
  syncNameHeight();
  if (!errName.hidden) clearErrors();
});
nameInput.addEventListener("keydown", (ev) => {
  const ke = ev as KeyboardEvent;
  if (ke.key === "Enter" && !ke.isComposing) {
    ke.preventDefault();
    void commit();
  }
});

chipToday.addEventListener("click", () => setDateOffset(0));
chipTomorrow.addEventListener("click", () => setDateOffset(1));
chipNextWeek.addEventListener("click", () => setDateOffset(7));
const toggleType = () => setType(type === "countdown" ? "anniversary" : "countdown");
iconTrigger.addEventListener("click", toggleType);
typeRow.addEventListener("click", toggleType);
dateRow.addEventListener("click", async () => {
  const picked = await nt.ui.pickDate();
  if (picked && isValidDate(picked)) setDate(picked);
});
saveButton.addEventListener("click", () => void commit());

async function commit(): Promise<void> {
  if (busy) return;
  clearErrors();
  const name = nameInput.value.trim();
  if (!name) {
    showError(errName, t("nameRequired"));
    nameInput.setAttribute("aria-invalid", "true");
    nameInput.focus();
    return;
  }
  if (!isValidDate(date)) {
    showError(errDate, t("dateRequired"));
    dateRow.focus();
    return;
  }
  busy = true;
  sheet.focus({ preventScroll: true });
  body.inert = true;
  saveButton.setAttribute("disabled", "");
  saveButton.setAttribute("aria-busy", "true");
  try {
    const entries = await loadEntries();
    const entry: Entry = {
      ...draftOf(),
      id: nt.id(),
      name,
      order: entries.reduce((m, e) => Math.max(m, e.order), 0) + 1,
      createdAt: Date.now(),
    };
    await saveEntry(entry);
    // 窗口内自己同步卡片：Android 上插件后台此刻可能没有运行
    await syncCards();
    await nt.ui.toast(t("savedToast"));
    await nt.ui.close();
  } catch {
    showError(errDate, t("saveFailed"));
  } finally {
    busy = false;
    body.inert = false;
    saveButton.removeAttribute("disabled");
    saveButton.removeAttribute("aria-busy");
  }
}

applyTexts();
setType("countdown");
sheet.tabIndex = -1;
nameInput.focus();
void nt.ui.showKeyboard().catch(() => {});
