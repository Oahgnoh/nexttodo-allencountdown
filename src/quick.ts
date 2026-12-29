/** 快捷入口（API 1.10）：不打开 NextTodo 就能快速新建一条倒数日 / 纪念日。
 *  Android 上本窗口运行时插件后台可能不在，所以写入与卡片同步都在这里等返回后再关闭窗口。 */

import "./base.css";
import "./quick.css";
import {
  type Entry,
  type EntryType,
  cardDisplayOf,
  dateStr,
  defaultColor,
  defaultIcon,
  isValidDate,
  loadEntries,
  saveEntry,
  todayStart,
} from "./model";
import { formatFormDate, previewText, t } from "./i18n";
import { syncContext } from "./env";
import { el, ntEl } from "./dom";
import { syncCards } from "./cards";

syncContext();

const app = document.querySelector<HTMLElement>("#app")!;

let type: EntryType = "countdown";
let busy = false;

const root = el("main", "q");

// ---- 名称（第一可聚焦元素：打开即可输入） ----
const nameField = el("label", "q-field");
const nameLabel = el("span", "q-label");
const nameInput = el("input", "q-input");
nameInput.type = "text";
nameInput.maxLength = 60;
nameInput.autocomplete = "off";
nameField.append(nameLabel, nameInput);

// ---- 日期 ----
const dateField = el("label", "q-field");
const dateLabel = el("span", "q-label");
const dateInput = el("input", "q-input");
dateInput.type = "date";
dateField.append(dateLabel, dateInput);

const chips = el("div", "q-chips");
const chipToday = ntEl("nt-button", "q-chip");
chipToday.setAttribute("variant", "text");
const chipTomorrow = ntEl("nt-button", "q-chip");
chipTomorrow.setAttribute("variant", "text");
const chipNextWeek = ntEl("nt-button", "q-chip");
chipNextWeek.setAttribute("variant", "text");
chips.append(chipToday, chipTomorrow, chipNextWeek);

// ---- 类型 ----
const kinds = el("div", "q-kinds");
const btnCountdown = ntEl("nt-button", "q-kind");
const btnAnniversary = ntEl("nt-button", "q-kind");
kinds.append(btnCountdown, btnAnniversary);

// ---- 实时摘要 ----
const summary = el("div", "q-summary");
const sumMain = el("b");
const sumDate = el("span");
summary.append(sumMain, sumDate);

const error = el("div", "q-error");
error.setAttribute("role", "alert");
error.hidden = true;

const saveButton = ntEl("nt-button", "q-save");

root.append(nameField, dateField, chips, kinds, summary, error, saveButton);
app.append(root);

function applyTexts(): void {
  nameLabel.textContent = t("quickName");
  nameInput.placeholder = t("namePlaceholder");
  dateLabel.textContent = t("quickDate");
  chipToday.textContent = t("quickToday");
  chipTomorrow.textContent = t("quickTomorrow");
  chipNextWeek.textContent = t("quickNextWeek");
  btnCountdown.textContent = t("typeCountdown");
  btnAnniversary.textContent = t("typeAnniversary");
  saveButton.textContent = t("quickSave");
  updateSummary();
}

function setType(next: EntryType): void {
  type = next;
  if (type === "countdown") {
    btnCountdown.removeAttribute("variant");
    btnAnniversary.setAttribute("variant", "text");
  } else {
    btnCountdown.setAttribute("variant", "text");
    btnAnniversary.removeAttribute("variant");
  }
  updateSummary();
}

function showError(message: string): void {
  error.textContent = message;
  error.hidden = !message;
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
    date: dateInput.value,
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

function updateSummary(): void {
  const date = dateInput.value;
  if (!isValidDate(date)) {
    sumMain.textContent = "";
    sumDate.textContent = "";
    return;
  }
  const d = cardDisplayOf(draftOf(), todayStart());
  if (!d.number) sumMain.textContent = t("today");
  else if (d.captionKey === "elapsed") sumMain.textContent = previewText("Passed", Number(d.number));
  else if (d.captionKey === "accumulated" || d.captionKey === "years") sumMain.textContent = previewText("Since", Number(d.number));
  else sumMain.textContent = previewText("Until", Number(d.number));
  sumDate.textContent = formatFormDate(d.target);
}

function setDate(offsetDays: number): void {
  const d = todayStart();
  d.setDate(d.getDate() + offsetDays);
  dateInput.value = dateStr(d);
  updateSummary();
}

nameInput.addEventListener("input", () => {
  if (!error.hidden) showError("");
});
dateInput.addEventListener("input", () => {
  if (!error.hidden) showError("");
  updateSummary();
});

chipToday.addEventListener("click", () => setDate(0));
chipTomorrow.addEventListener("click", () => setDate(1));
chipNextWeek.addEventListener("click", () => setDate(7));
btnCountdown.addEventListener("click", () => setType("countdown"));
btnAnniversary.addEventListener("click", () => setType("anniversary"));

for (const node of [nameInput, dateInput]) {
  node.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.isComposing) {
      ev.preventDefault();
      void commit();
    }
  });
}
saveButton.addEventListener("click", () => void commit());

async function commit(): Promise<void> {
  if (busy) return;
  showError("");
  const name = nameInput.value.trim();
  if (!name) {
    showError(t("nameRequired"));
    nameInput.focus();
    return;
  }
  const date = dateInput.value;
  if (!isValidDate(date)) {
    showError(t("dateRequired"));
    dateInput.focus();
    return;
  }
  busy = true;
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
    showError(t("saveFailed"));
  } finally {
    busy = false;
    saveButton.removeAttribute("disabled");
    saveButton.removeAttribute("aria-busy");
  }
}

dateInput.value = dateStr(todayStart());
applyTexts();
setType("countdown");
nt.on("context", () => {
  syncContext();
  applyTexts();
});
nameInput.focus();
void nt.ui.showKeyboard().catch(() => {});
