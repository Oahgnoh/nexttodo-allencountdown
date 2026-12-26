import {
  BADGE_TONES,
  ENTRY_COLORS,
  ICON_SHAPES,
  REMIND_OFFSETS,
  type Entry,
  type RemindOffset,
  type Repeat,
  type Timing,
  ageOf,
  cardDisplayOf,
  dateStr,
  entryEditKey,
  isValidDate,
  isValidEntryDate,
  isYearlessBirthday,
  normalizeRemind,
  pad,
  parseDate,
  todayStart,
} from "./model";
import {
  LUNAR_MAX_YEAR,
  LUNAR_MIN_YEAR,
  type LunarDate,
  lunarDaysOf,
  lunarLeapMonth,
  lunarToSolar,
  solarToLunar,
} from "./lunar";
import {
  formatFormDate,
  iconLabel,
  lunarDateWithYear,
  lunarDayName,
  lunarLabelWithYear,
  lunarMonthName,
  previewText,
  remindChipLabel,
  repeatLabel,
  solarDayOption,
  solarMonthOption,
  solarYearOption,
  t,
} from "./i18n";
import { ENTRY_ICONS, iconEl } from "./icons";
import { entryDateLabel } from "./entry-date";
import { cap, el, ntEl } from "./dom";
import { savedRemindEnabled, savedRemindTime, saveShape, savedUseBadge } from "./prefs";
import { stampBadge } from "./badge";
import type { FormCloseResult, FormSaveError } from "./form-dialog-data";

const REPEATS: Repeat[] = ["none", "daily", "weekly", "monthly", "yearly"];
const ANNIVERSARY_REPEATS: Repeat[] = ["none", "yearly"];

export interface FormSheetOptions {
  initial: Entry;
  /** 从撤销、保存失败或冲突取消恢复的草稿。 */
  initialDraft?: Entry;
  saveError?: FormSaveError;
  onDraft(draft: Entry): void;
  onClose(result: FormCloseResult): Promise<void>;
}

export interface FormSheet {
  back(): void;
}

/** 表单顶部的实时摘要：天数语义 + 周年/周岁，纪念日倒计时与卡片保持同一套展示。 */
function summaryOf(e: Entry): string {
  const today = todayStart();
  const d = cardDisplayOf(e, today);
  let main: string;
  if (!d.number) main = t("previewToday");
  else if (d.captionKey === "elapsed") main = previewText("Passed", Number(d.number));
  else if (d.captionKey === "accumulated" || d.captionKey === "years") main = previewText("Since", Number(d.number));
  else main = previewText("Until", Number(d.number));
  const parts = [main];
  if (d.captionKey === "years") parts.push(t("years", { n: d.captionArg ?? 0 }));
  if (d.captionKey === "toYears") parts.push(t("toYears", { n: d.captionArg ?? 0 }));
  const age = ageOf(e, today);
  if (age !== null) parts.push(t("yearsOld", { n: age }));
  return parts.join(" · ");
}

function onEnter(node: HTMLElement, fn: () => void) {
  node.addEventListener("keydown", (ev) => {
    const ke = ev as KeyboardEvent;
    if (ke.key === "Enter" && !ke.isComposing) {
      ke.preventDefault();
      fn();
    }
  });
}

/** 新建/编辑对话框的内容；标题、遮罩和入场动画由宿主绘制。 */
export function showForm(opts: FormSheetOptions): FormSheet {
  const draft: Entry = { ...(opts.initialDraft ?? opts.initial) };
  const initialKey = entryEditKey(opts.initial);
  let lastCheckpointKey = entryEditKey(draft);
  const checkpoint = () => {
    const key = entryEditKey(draft);
    if (key === lastCheckpointKey) return;
    lastCheckpointKey = key;
    opts.onDraft(draft);
  };
  let busy = false;
  let closed = false;
  let choosing = false;

  const sheet = el("section", "host-form-content");
  const body = el("div");
  sheet.append(body);

  const page = el("div", "edit-page");

  const errName = el("div", "form-error");
  errName.setAttribute("role", "alert");
  errName.hidden = true;
  const errDate = el("div", "form-error");
  errDate.setAttribute("role", "alert");
  errDate.hidden = true;
  const errSubmit = el("div", "form-error");
  errSubmit.setAttribute("role", "alert");
  errSubmit.tabIndex = -1;
  errSubmit.hidden = true;

  const setError = (node: HTMLElement, message: string) => {
    node.textContent = message;
    node.hidden = false;
  };
  const clearErrors = () => {
    for (const node of [errName, errDate, errSubmit]) {
      node.textContent = "";
      node.hidden = true;
    }
    nameInput.removeAttribute("aria-invalid");
  };

  // ---- 顶部：图标（点击展开选择面板）+ 名称 + 实时摘要 ----
  const hero = el("div", "hero");
  const iconTrigger = el("button", "icon-trigger");
  iconTrigger.type = "button";
  iconTrigger.setAttribute("aria-label", t("icon"));
  iconTrigger.setAttribute("aria-expanded", "false");
  iconTrigger.setAttribute("aria-controls", "icon-sheet");
  const preview = el("span", `preview-icon preview-${draft.type}`);
  preview.dataset.color = draft.color;
  preview.dataset.shape = draft.shape;
  preview.setAttribute("aria-hidden", "true");
  preview.append(iconEl(draft.icon, 28));
  const caret = el("span", "icon-caret");
  caret.setAttribute("aria-hidden", "true");
  caret.append(iconEl("chevron-down", 12));
  iconTrigger.append(preview, caret);

  const heroMain = el("div", "hero-main");
  // 用可自动增高的文本域代替单行输入：长名称在窄屏自动换行，不再横向截断
  const nameInput = el("textarea", "name-input") as HTMLTextAreaElement;
  nameInput.rows = 1;
  nameInput.value = draft.name;
  nameInput.maxLength = 60;
  nameInput.placeholder = t("namePlaceholder");
  nameInput.autocomplete = "off";
  nameInput.setAttribute("aria-label", t("name"));
  const syncNameHeight = () => {
    nameInput.style.height = "auto";
    const max = 124;
    nameInput.style.height = `${Math.min(nameInput.scrollHeight, max)}px`;
    nameInput.style.overflowY = nameInput.scrollHeight > max ? "auto" : "hidden";
  };
  nameInput.addEventListener("input", () => {
    draft.name = nameInput.value;
    checkpoint();
    syncNameHeight();
    if (!errName.hidden) {
      errName.hidden = true;
      errName.textContent = "";
    }
    nameInput.removeAttribute("aria-invalid");
  });
  onEnter(nameInput, () => void commit());

  const summary = el("div", "hero-summary");
  summary.setAttribute("aria-live", "polite");
  const updateSummary = () => {
    checkpoint();
    summary.textContent = summaryOf(draft);
  };
  updateSummary();
  heroMain.append(nameInput, summary);
  hero.append(iconTrigger, heroMain);
  page.append(hero);

  page.append(errName);

  // ---- 图标选择面板：默认收起，点击图标触发展开；选中图标后保持展开，可继续调整颜色与形状 ----
  const iconSheet = el("div", "icon-sheet");
  iconSheet.id = "icon-sheet";
  iconSheet.inert = true;
  const closeIconSheet = (returnFocus = false) => {
    iconSheet.classList.remove("open");
    iconSheet.inert = true;
    iconTrigger.setAttribute("aria-expanded", "false");
    if (returnFocus) iconTrigger.focus({ preventScroll: true });
  };
  const syncSelected = () => {
    for (const c of iconSheet.querySelectorAll<HTMLElement>(".icon-choice")) {
      c.classList.toggle("selected", c.dataset.icon === draft.icon);
    }
  };
  const selectIcon = (name: string) => {
    draft.icon = name;
    checkpoint();
    preview.replaceChildren(iconEl(name, 28));
    syncSelected();
  };
  const iconChoice = (name: string) => {
    const b = el("button", "icon-choice" + (name === draft.icon ? " selected" : ""));
    b.type = "button";
    b.setAttribute("aria-label", iconLabel(name));
    b.title = iconLabel(name);
    b.dataset.icon = name;
    b.append(iconEl(name, 20));
    b.addEventListener("click", () => selectIcon(name));
    return b;
  };
  // 面板顶部：颜色与形状，可选状态与上方预览保持一致
  const controls = el("div", "icon-controls");
  const optionRow = (labelKey: string) => {
    const row = el("div", "option-row");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", t(labelKey));
    row.append(el("span", "option-label", t(labelKey)));
    return row;
  };

  const colorRow = optionRow("color");
  const swatches = el("div", "swatches");
  for (const c of ENTRY_COLORS) {
    const b = el("button", "swatch-btn");
    b.type = "button";
    b.dataset.color = c;
    b.setAttribute("aria-label", t(`color${cap(c)}`));
    b.title = t(`color${cap(c)}`);
    b.append(el("span", "color-dot"));
    b.addEventListener("click", () => {
      draft.color = c;
      checkpoint();
      preview.dataset.color = c;
      syncOptions();
    });
    swatches.append(b);
  }
  colorRow.append(swatches);

  const shapeRow = optionRow("shape");
  const shapes = el("div", "shapes");
  const shapeButtons: HTMLButtonElement[] = [];
  for (const sh of ICON_SHAPES) {
    const b = el("button", "shape-choice");
    b.type = "button";
    b.dataset.shape = sh;
    b.append(el("span", `shape-glyph shape-${sh}`), el("span", undefined, t(`shape${cap(sh)}`)));
    b.addEventListener("click", () => {
      draft.shape = sh;
      checkpoint();
      preview.dataset.shape = sh;
      saveShape(sh);
      syncOptions();
    });
    shapeButtons.push(b);
    shapes.append(b);
  }
  shapeRow.append(shapes);
  controls.append(colorRow, shapeRow);

  const syncOptions = () => {
    for (const b of swatches.querySelectorAll<HTMLElement>(".swatch-btn")) {
      const on = b.dataset.color === draft.color;
      b.classList.toggle("selected", on);
      b.setAttribute("aria-pressed", String(on));
    }
    for (const b of shapeButtons) {
      const on = b.dataset.shape === draft.shape;
      b.classList.toggle("selected", on);
      b.setAttribute("aria-pressed", String(on));
    }
  };
  syncOptions();

  const grid = el("div", "icon-grid");
  for (const name of ENTRY_ICONS) grid.append(iconChoice(name));
  iconSheet.append(controls, grid);
  page.append(iconSheet);
  // 展开后把当前选中的图标滚到面板中间（等展开过渡完成再算高度，避免高度为 0 时算错）
  const scrollToSelected = () => {
    if (!iconSheet.classList.contains("open")) return;
    const btn = iconSheet.querySelector<HTMLElement>(".icon-choice.selected");
    if (!btn) return;
    const sheetRect = iconSheet.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    const pad = 8;
    if (btnRect.top >= sheetRect.top + pad && btnRect.bottom <= sheetRect.bottom - pad) return;
    iconSheet.scrollTop += btnRect.top - sheetRect.top - (sheetRect.height - btnRect.height) / 2;
  };
  iconTrigger.addEventListener("click", (ev) => {
    const open = !iconSheet.classList.contains("open");
    if (open) syncSelected();
    iconSheet.classList.toggle("open", open);
    iconSheet.inert = !open;
    iconTrigger.setAttribute("aria-expanded", String(open));
    if (open) {
      iconSheet.scrollIntoView({ block: "nearest" });
      requestAnimationFrame(scrollToSelected);
      iconSheet.addEventListener("transitionend", scrollToSelected, { once: true });
      window.setTimeout(scrollToSelected, 320);
      if (ev.detail === 0) {
        iconSheet.querySelector<HTMLElement>(".icon-choice.selected")?.focus({ preventScroll: true });
      }
    }
  });
  nameInput.addEventListener("focus", () => {
    if (iconSheet.classList.contains("open")) closeIconSheet();
  });
  const onEscape = (ev: KeyboardEvent) => {
    if (ev.key !== "Escape") return;
    if (busy) {
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }
    if (pickerOpen()) {
      ev.preventDefault();
      ev.stopPropagation();
      closePicker();
    } else if (iconSheet.classList.contains("open")) {
      ev.preventDefault();
      ev.stopPropagation();
      closeIconSheet(true);
    }
  };
  document.addEventListener("keydown", onEscape, true);

  // ---- 字段组：NextTodo 原生 nt-row（按下层、分隔线、圆角、磨砂都跟随主题）----
  const fields = el("div", "fields");
  const buildRow = (cls: string, iconName: string, labelKey: string, value: string) => {
    const row = ntEl("nt-row", `field-row ${cls}`);
    row.setAttribute("clickable", "");
    row.setAttribute("chevron", "");
    const main = el("span", "field-main");
    const iconWrap = el("span", "field-icon");
    iconWrap.append(iconEl(iconName, 20));
    main.append(iconWrap, el("span", "field-label", t(labelKey)));
    const val = el("span", "field-value", value);
    val.slot = "end";
    row.append(main, val);
    return { row, val };
  };

  const canLunar = draft.type === "birthday" || draft.type === "anniversary";
  const dateDisplay = () => {
    if (isYearlessBirthday(draft)) return entryDateLabel(draft);
    if (canLunar && draft.lunar) {
      const base = parseDate(draft.date);
      const baseL = solarToLunar(base);
      return lunarLabelWithYear(draft.lunar, baseL?.year ?? base.getFullYear());
    }
    return formatFormDate(parseDate(draft.date));
  };
  const dateField = buildRow("date-row", "calendar", "date", dateDisplay());
  const dateRow = dateField.row;
  const dateValue = dateField.val;
  dateRow.setAttribute("aria-haspopup", "dialog");
  dateRow.setAttribute("aria-expanded", "false");

  // ---- 历法切换（只对生日 / 纪念日开放）：公历与农历共用同一套滚轮弹窗 ----
  let refreshRepeatRow: () => void = () => {};
  let calendarSeg: (HTMLElement & { value: string }) | null = null;
  if (canLunar) {
    const calRow = ntEl("nt-row", "field-row calendar-row");
    const calMain = el("span", "field-main");
    const calIcon = el("span", "field-icon");
    calIcon.append(iconEl("calendar", 20));
    calMain.append(calIcon, el("span", "field-label", t("calendarSystem")));
    const seg = ntEl("nt-segmented", "form-calendar-seg") as HTMLElement & { value: string };
    for (const v of ["solar", "lunar"]) {
      const opt = document.createElement("option");
      opt.value = v;
      opt.textContent = t(v === "lunar" ? "lunarCalendar" : "solarCalendar");
      seg.append(opt);
    }
    seg.slot = "end";
    seg.setAttribute("value", draft.lunar ? "lunar" : "solar");
    calendarSeg = seg;
    seg.addEventListener("change", () => {
      const mode = seg.value === "lunar" ? "lunar" : "solar";
      if (isYearlessBirthday(draft)) {
        // 没有出生年就无法换算历法，让用户核对新历法的月日，取消不改原值。
        openPicker(mode, seg);
        return;
      }
      if (mode === "lunar") {
        if (!draft.lunar) {
          // 以当前公历日期对应的农历作为初始值，随后可在日期行里细调
          const l = solarToLunar(parseDate(draft.date));
          if (!l) {
            seg.value = "solar";
            return;
          }
          draft.lunar = { month: l.month, day: l.day, leap: l.leap };
        }
        // 农历只按年重复：纪念日若在「不重复」则改为每年
        if (draft.type === "anniversary" && draft.repeat !== "yearly") draft.repeat = "yearly";
      } else {
        draft.lunar = null;
      }
      refreshRepeatRow();
      dateValue.textContent = dateDisplay();
      updateSummary();
      if (!errDate.hidden) {
        errDate.hidden = true;
        errDate.textContent = "";
      }
    });
    calRow.append(calMain, seg);
    fields.append(calRow);
  }
  // 历法行排在日期行上方，先选历法再选日期
  fields.append(dateRow);

  // 生日 / 纪念日：卡片与详情页的周年徽章可选金属配色（香槟 / 冷银 / 蜜桃 / 白瓷）
  let badgeRow: HTMLElement | undefined;
  if (savedUseBadge() && (draft.type === "birthday" || draft.type === "anniversary")) {
    badgeRow = ntEl("nt-row", "field-row badge-row");
    badgeRow.hidden = isYearlessBirthday(draft);
    const badgeMain = el("span", "field-main");
    const badgeIcon = el("span", "field-icon");
    badgeIcon.append(iconEl("award", 20));
    badgeMain.append(badgeIcon, el("span", "field-label", t(draft.type === "birthday" ? "badge" : "badgeAnniversary")));
    const badgeChoices = el("span", "badge-choices");
    badgeChoices.slot = "end";
    const badgeButtons: HTMLButtonElement[] = [];
    for (const tone of BADGE_TONES) {
      const b = el("button", `badge-choice age-badge age-badge-${tone}`);
      stampBadge(b, tone);
      b.type = "button";
      b.dataset.tone = tone;
      b.setAttribute("aria-label", t(`badge${cap(tone)}`));
      b.title = t(`badge${cap(tone)}`);
      b.textContent = t(`badge${cap(tone)}`);
      b.addEventListener("click", () => {
        draft.badge = tone;
        checkpoint();
        syncBadge();
      });
      badgeButtons.push(b);
      badgeChoices.append(b);
    }
    const syncBadge = () => {
      for (const b of badgeButtons) {
        const on = b.dataset.tone === draft.badge;
        b.classList.toggle("selected", on);
        b.setAttribute("aria-pressed", String(on));
      }
    };
    syncBadge();
    badgeRow.append(badgeMain, badgeChoices);
    fields.append(badgeRow);
  }

  // 日期选择器中的年份开关只影响本次选择，确认后才写入草稿。
  const monthDayOnly = ntEl("nt-switch", "month-day-only") as HTMLInputElement;
  monthDayOnly.slot = "end";
  monthDayOnly.setAttribute("aria-label", t("monthDayOnly"));
  monthDayOnly.addEventListener("change", () => {
    // 补年份时，当前年份可能没有 2 月 29 日、某个闰月或三十。保留用户原选的月日，
    // 转到支持该日期的年份时自动恢复，直到用户主动改月或日。
    const selection = pickerKind === "lunar" ? lunarState : solarState;
    if (!monthDayOnly.checked && selection) {
      preferredDay = { day: selection.day, leap: pickerKind === "lunar" && !!lunarState?.leap };
    }
    if (pickerKind === "lunar" && lunarState) lunarState = normalizeSel({ ...lunarState, ...preferredDay });
    if (pickerKind === "solar" && solarState) solarState = normalizeSolar({ ...solarState, ...preferredDay });
    renderPicker();
    updatePickerHint();
  });
  interface LunarSel extends LunarDate {
    year: number;
  }
  interface SolarSel {
    year: number;
    month: number;
    day: number;
  }
  type PickerKind = "solar" | "lunar";
  let pickerKind: PickerKind | null = null;
  let lunarState: LunarSel | null = null;
  let solarState: SolarSel | null = null;
  let preferredDay: { day: number; leap: boolean } | null = null;
  const pickerOpen = () => pickerKind !== null;

  const normalizeSel = (raw: LunarSel): LunarSel => {
    const year = Math.min(Math.max(raw.year, LUNAR_MIN_YEAR), LUNAR_MAX_YEAR);
    const month = Math.min(12, Math.max(1, raw.month));
    if (monthDayOnly.checked) return { year, month, day: Math.min(30, Math.max(1, raw.day)), leap: raw.leap };
    let leap = raw.leap && lunarLeapMonth(year) === month;
    let max = leap ? lunarDaysOf(year, month, true) : lunarDaysOf(year, month, false);
    if (!max) {
      leap = false;
      max = lunarDaysOf(year, month, false) || 30;
    }
    return { year, month, day: Math.min(max, Math.max(1, raw.day)), leap };
  };
  const initialLunar = (): LunarSel => {
    if (isYearlessBirthday(draft)) {
      const [month, day] = draft.date.split("-").map(Number);
      const year = solarToLunar(todayStart())?.year ?? new Date().getFullYear();
      return normalizeSel({ year, month, day, leap: draft.lunar?.leap ?? false });
    }
    const base = parseDate(draft.date);
    const baseL = solarToLunar(base);
    const todayL = solarToLunar(todayStart());
    if (draft.lunar) {
      return normalizeSel({ year: baseL?.year ?? todayL?.year ?? new Date().getFullYear(), ...draft.lunar });
    }
    if (baseL) return normalizeSel({ year: baseL.year, month: baseL.month, day: baseL.day, leap: baseL.leap });
    const y = todayL?.year ?? new Date().getFullYear();
    return normalizeSel({ year: y, month: todayL?.month ?? 1, day: todayL?.day ?? 1, leap: false });
  };

  // 公历滚轮范围：覆盖 1900–2100，若草稿日期在此之外则把边界撑开，避免选中的日期被夹掉
  const solarBounds = () => {
    const y = isYearlessBirthday(draft) ? 1900 : parseDate(draft.date).getFullYear();
    const lo = Math.min(1900, Number.isFinite(y) ? y : 1900);
    const hi = Math.max(2100, Number.isFinite(y) ? y : 2100);
    return [lo, hi];
  };
  const solarDays = (year: number, month: number) => new Date(monthDayOnly.checked ? 2000 : year, month, 0).getDate();
  const normalizeSolar = (raw: SolarSel): SolarSel => {
    const [lo, hi] = solarBounds();
    const year = Math.min(Math.max(raw.year, lo), hi);
    const month = Math.min(12, Math.max(1, raw.month));
    const day = Math.min(solarDays(year, month), Math.max(1, raw.day));
    return { year, month, day };
  };
  const initialSolar = (): SolarSel => {
    if (isYearlessBirthday(draft)) {
      const [month, day] = draft.date.split("-").map(Number);
      return normalizeSolar({ year: new Date().getFullYear(), month, day });
    }
    const base = isValidDate(draft.date) ? parseDate(draft.date) : todayStart();
    return normalizeSolar({ year: base.getFullYear(), month: base.getMonth() + 1, day: base.getDate() });
  };

  // 宿主滚动的是整个 iframe，iframe 本身可能比可见区域高。遮罩覆盖表单，卡片只占可见部分。
  const pickerOverlay = el("div", "picker-overlay");
  const pickerViewport = el("div", "picker-viewport");
  const pickerSheet = el("section", "sheet picker-sheet");
  pickerSheet.setAttribute("role", "dialog");
  pickerSheet.setAttribute("aria-modal", "true");
  pickerSheet.setAttribute("aria-labelledby", "picker-title");
  pickerSheet.tabIndex = -1;
  const pkHead = el("div", "sheet-head picker-sheet-head");
  const pkTitle = el("h2", "sheet-title");
  pkTitle.id = "picker-title";
  pkHead.append(pkTitle);
  const pkClose = el("button", "sheet-close");
  pkClose.type = "button";
  pkClose.setAttribute("aria-label", t("close"));
  pkClose.append(iconEl("x", 20));
  pkClose.addEventListener("click", closePicker);
  pkHead.append(pkClose);
  const pickerBody = el("div", "picker-body");
  if (draft.type === "birthday") {
    const row = ntEl("nt-row", "month-day-row");
    row.append(document.createTextNode(t("monthDayOnly")), monthDayOnly);
    pickerBody.append(row);
  }
  const pickerWheels = el("div", "picker-wheels");
  const pickerHint = el("div", "picker-correspond");
  pickerHint.setAttribute("aria-live", "polite");
  pickerBody.append(pickerWheels, pickerHint);
  const pkActions = el("div", "dialog-actions picker-actions");
  const pkCancel = ntEl("nt-button", "d-cancel picker-cancel");
  pkCancel.setAttribute("variant", "text");
  pkCancel.textContent = t("cancel");
  pkCancel.addEventListener("click", closePicker);
  const pkOk = ntEl("nt-button", "picker-ok");
  pkOk.textContent = t("lunarConfirm");
  pkOk.addEventListener("click", () => confirmPicker());
  pkActions.append(pkCancel, pkOk);
  pickerSheet.append(pkHead, pickerBody, pkActions);
  pickerViewport.append(pickerSheet);
  pickerOverlay.append(pickerViewport);
  pickerOverlay.addEventListener("click", (ev) => {
    if (ev.target === pickerOverlay || ev.target === pickerViewport) closePicker();
  });

  let pickerTrigger: HTMLElement = dateRow;
  let pickerObserver: IntersectionObserver | undefined;
  function fitPicker() {
    if (typeof IntersectionObserver === "undefined") {
      pickerSheet.focus({ preventScroll: true });
      return;
    }
    // 不用 display:none，原生滚轮挂载时需要测量选中行。
    pickerViewport.classList.add("measuring");
    pickerObserver = new IntersectionObserver((entries, observer) => {
      if (observer !== pickerObserver) return;
      const frame = entries.find((entry) => entry.target === pickerOverlay);
      if (!frame) {
        // 宿主等高滚动时遮罩的相交比例不变；原可见区被裁切后重新取一次交集。
        if (entries.some((entry) => entry.boundingClientRect.height - entry.intersectionRect.height > 1)) {
          observer.unobserve(pickerOverlay);
          observer.observe(pickerOverlay);
        }
        return;
      }
      if (!frame.intersectionRect.height) return;
      const top = Math.ceil(frame.intersectionRect.top - frame.boundingClientRect.top);
      const bottom = Math.ceil(frame.boundingClientRect.bottom - frame.intersectionRect.bottom);
      pickerViewport.style.top = `${top}px`;
      pickerViewport.style.bottom = `${bottom}px`;
      if (pickerViewport.classList.contains("measuring")) {
        pickerViewport.classList.remove("measuring");
        pickerSheet.focus({ preventScroll: true });
        observer.observe(pickerViewport);
      }
    }, { threshold: Array.from({ length: 201 }, (_, i) => i / 200) });
    pickerObserver.observe(pickerOverlay);
  }

  function updatePickerHint() {
    if (monthDayOnly.checked) {
      pickerHint.textContent = t("monthDayHint");
      return;
    }
    if (pickerKind === "lunar" && lunarState) {
      const s = lunarState;
      const solar = lunarToSolar(s.year, s.month, s.day, s.leap);
      pickerHint.textContent = solar ? t("lunarCorrespond", { date: formatFormDate(solar) }) : "";
    } else if (pickerKind === "solar" && solarState) {
      const s = solarState;
      const date = new Date(s.year, s.month - 1, s.day);
      const l = solarToLunar(date);
      pickerHint.textContent = l
        ? t("solarCorrespond", { date: lunarDateWithYear({ month: l.month, day: l.day, leap: l.leap }, l.year) })
        : "";
    }
  }

  function makeWheel(kind: "year" | "month" | "day", options: { value: string; label: string }[], value: string, label: string, onChange: (v: string) => void): HTMLElement {
    // 宿主接口 1.2 才有 nt-wheel；旧宿主降级为原生 select，保证仍可选日期
    if (customElements.get("nt-wheel")) {
      const wheel = ntEl("nt-wheel", "picker-wheel") as HTMLElement & { value: string };
      wheel.setAttribute("aria-label", label);
      for (const o of options) {
        const opt = document.createElement("option");
        opt.value = o.value;
        opt.label = o.label;
        opt.textContent = o.label;
        wheel.append(opt);
      }
      wheel.setAttribute("value", value);
      wheel.addEventListener("change", () => onChange(String(wheel.value)));
      return wheel;
    }
    const select = el("select", "picker-select") as HTMLSelectElement;
    select.setAttribute("aria-label", label);
    for (const o of options) {
      const opt = document.createElement("option");
      opt.value = o.value;
      opt.textContent = o.label;
      select.append(opt);
    }
    select.value = value;
    select.dataset.kind = kind;
    select.addEventListener("change", () => onChange(select.value));
    return select;
  }

  function renderPicker() {
    if (pickerKind === "lunar" && lunarState) {
      const s = lunarState;
      const years = [] as { value: string; label: string }[];
      for (let y = LUNAR_MIN_YEAR; !monthDayOnly.checked && y <= LUNAR_MAX_YEAR; y++) {
        years.push({ value: String(y), label: t("lunarYearOption", { y }) });
      }
      const leapMonth = lunarLeapMonth(s.year);
      const months = [] as { value: string; label: string }[];
      for (let m = 1; m <= 12; m++) {
        months.push({ value: String(m), label: lunarMonthName(m, false) });
        if (monthDayOnly.checked || leapMonth === m) months.push({ value: `${m}L`, label: lunarMonthName(m, true) });
      }
      const maxDay = monthDayOnly.checked ? 30 : lunarDaysOf(s.year, s.month, s.leap) || 30;
      const days = [] as { value: string; label: string }[];
      for (let d = 1; d <= maxDay; d++) days.push({ value: String(d), label: lunarDayName(d) });
      pickerWheels.replaceChildren(
        ...(!years.length ? [] : [makeWheel("year", years, String(s.year), t("lunarYearCol"), (v) => {
          if (!lunarState) return;
          lunarState = normalizeSel({ ...lunarState, ...preferredDay, year: Number(v) });
          renderPicker();
          updatePickerHint();
        })]),
        makeWheel("month", months, s.leap ? `${s.month}L` : String(s.month), t("lunarMonthCol"), (v) => {
          if (!lunarState) return;
          preferredDay = null;
          const leap = v.endsWith("L");
          lunarState = normalizeSel({ ...lunarState, month: parseInt(v, 10), leap });
          renderPicker();
          updatePickerHint();
        }),
        makeWheel("day", days, String(s.day), t("lunarDayCol"), (v) => {
          if (!lunarState) return;
          preferredDay = null;
          lunarState = normalizeSel({ ...lunarState, day: Number(v) });
          updatePickerHint();
        }),
      );
      return;
    }
    if (pickerKind === "solar" && solarState) {
      const s = solarState;
      const [lo, hi] = solarBounds();
      const years = [] as { value: string; label: string }[];
      for (let y = lo; !monthDayOnly.checked && y <= hi; y++) years.push({ value: String(y), label: solarYearOption(y) });
      const months = [] as { value: string; label: string }[];
      for (let m = 1; m <= 12; m++) months.push({ value: String(m), label: solarMonthOption(m) });
      const days = [] as { value: string; label: string }[];
      for (let d = 1; d <= solarDays(s.year, s.month); d++) days.push({ value: String(d), label: solarDayOption(d) });
      pickerWheels.replaceChildren(
        ...(!years.length ? [] : [makeWheel("year", years, String(s.year), t("solarYearCol"), (v) => {
          if (!solarState) return;
          solarState = normalizeSolar({ ...solarState, ...preferredDay, year: Number(v) });
          renderPicker();
          updatePickerHint();
        })]),
        makeWheel("month", months, String(s.month), t("solarMonthCol"), (v) => {
          if (!solarState) return;
          preferredDay = null;
          solarState = normalizeSolar({ ...solarState, month: Number(v) });
          renderPicker();
          updatePickerHint();
        }),
        makeWheel("day", days, String(s.day), t("solarDayCol"), (v) => {
          if (!solarState) return;
          preferredDay = null;
          solarState = normalizeSolar({ ...solarState, day: Number(v) });
          updatePickerHint();
        }),
      );
    }
  }

  function openPicker(kind: PickerKind, trigger = dateRow) {
    if (busy || closed || choosing || pickerOpen() || (kind === "lunar" && !canLunar)) return;
    pickerTrigger = trigger;
    pickerKind = kind;
    preferredDay = null;
    monthDayOnly.checked = isYearlessBirthday(draft);
    if (kind === "lunar") lunarState = initialLunar();
    else solarState = initialSolar();
    pkTitle.textContent = t(kind === "lunar" ? "lunarPickerTitle" : "solarPickerTitle");
    dateRow.setAttribute("aria-expanded", "true");
    sheet.inert = true;
    document.body.append(pickerOverlay);
    fitPicker();
    renderPicker();
    updatePickerHint();
    pickerSheet.scrollTop = 0;
    pickerBody.scrollTop = 0;
  }

  function closePicker() {
    if (!pickerKind) return;
    pickerKind = null;
    pickerObserver?.disconnect();
    pickerObserver = undefined;
    if (calendarSeg) calendarSeg.value = draft.lunar ? "lunar" : "solar";
    pickerOverlay.remove();
    sheet.inert = false;
    dateRow.setAttribute("aria-expanded", "false");
    pickerTrigger.focus({ preventScroll: true });
  }

  function confirmPicker() {
    const selection = pickerKind === "lunar" ? lunarState : solarState;
    if (monthDayOnly.checked && selection && draft.type === "birthday") {
      const { month, day } = selection;
      draft.date = `${pad(month)}-${pad(day)}`;
      draft.lunar = pickerKind === "lunar" && lunarState ? { month, day, leap: lunarState.leap } : null;
    } else if (pickerKind === "lunar" && lunarState) {
      const s = lunarState;
      const solar = lunarToSolar(s.year, s.month, s.day, s.leap);
      if (!solar) return;
      draft.date = dateStr(solar);
      draft.lunar = { month: s.month, day: s.day, leap: s.leap };
      if (draft.type === "anniversary" && draft.repeat !== "yearly") {
        draft.repeat = "yearly";
        refreshRepeatRow();
      }
    } else if (pickerKind === "solar" && solarState) {
      const s = solarState;
      draft.date = dateStr(new Date(s.year, s.month - 1, s.day));
      draft.lunar = null;
    } else {
      return;
    }
    if (badgeRow) badgeRow.hidden = isYearlessBirthday(draft);
    dateValue.textContent = dateDisplay();
    updateSummary();
    if (!errDate.hidden) {
      errDate.hidden = true;
      errDate.textContent = "";
    }
    closePicker();
  }

  dateRow.addEventListener("click", () => {
    openPicker(canLunar && draft.lunar ? "lunar" : "solar");
  });
  // 计时方式行先占位声明，供「重复」变更时联动显隐
  let timingRow: HTMLElement | undefined;
  let timingValue: HTMLElement | undefined;
  let startRowRef: HTMLElement | undefined;

  // 农历纪念日只能按农历每年重复，文案与选项都显示「每年（农历）」
  const repeatDisplay = (r: Repeat) =>
    canLunar && draft.lunar && draft.type === "anniversary" && r === "yearly"
      ? t("repeatYearlyLunar")
      : repeatLabel(r, draft.type);

  // 生日固定每年重复；纪念日只在「不重复 / 每年（周年）」间选择；倒数日支持全部周期。
  if (draft.type !== "birthday") {
    const repeats = draft.type === "anniversary" ? ANNIVERSARY_REPEATS : REPEATS;
    const repeatField = buildRow("repeat-row", "refresh-cw", "repeat", repeatDisplay(draft.repeat));
    const repeatRow = repeatField.row;
    const repeatValue = repeatField.val;
    repeatRow.setAttribute("aria-haspopup", "menu");

    repeatRow.addEventListener("click", async () => {
      if (choosing || busy) return;
      if (iconSheet.classList.contains("open")) closeIconSheet();
      choosing = true;
      try {
        const picked = await nt.ui.choose(
          repeats.map((r) => ({ value: r, label: repeatDisplay(r) })),
          { at: repeatRow, value: draft.repeat },
        );
        if (picked && !closed) {
          draft.repeat = picked as Repeat;
          // 不重复的纪念日不再适用农历：清除农历并按公历展示，避免界面显示农历却按公历计算
          if (draft.repeat !== "yearly" && draft.lunar) {
            draft.lunar = null;
            if (calendarSeg) calendarSeg.value = "solar";
            dateValue.textContent = dateDisplay();
          }
          repeatValue.textContent = repeatDisplay(picked as Repeat);
          syncTimingRow();
          updateSummary();
        }
      } catch {
        // 取消或不可用：保持原值
      } finally {
        choosing = false;
      }
    });
    fields.append(repeatRow);
    refreshRepeatRow = () => {
      repeatValue.textContent = repeatDisplay(draft.repeat);
      syncTimingRow();
    };
  }

  // 纪念日可选展示方式：正计时（累计已过天数，默认）或倒计时（距下一次周年）。
  // 倒计时只对「每年（周年）」有意义，不重复的纪念日隐藏该项并固定为正计时。
  // 排在「重复」下方，先选重复周期再决定计时方式，更符合操作直觉。
  if (draft.type === "anniversary") {
    const timings: Timing[] = ["up", "down"];
    const timingField = buildRow("timing-row", "timer", "timing", t(`timing${cap(draft.timing)}`));
    timingRow = timingField.row;
    timingValue = timingField.val;
    timingRow.setAttribute("aria-haspopup", "menu");
    timingRow.addEventListener("click", async () => {
      if (choosing || busy) return;
      if (iconSheet.classList.contains("open")) closeIconSheet();
      choosing = true;
      try {
        const picked = await nt.ui.choose(
          timings.map((tm) => ({ value: tm, label: t(`timing${cap(tm)}`) })),
          { at: timingRow!, value: draft.timing },
        );
        if (picked && !closed) {
          draft.timing = picked as Timing;
          if (timingValue) timingValue.textContent = t(`timing${cap(picked)}`);
          syncStartRow();
          updateSummary();
        }
      } catch {
        // 取消或不可用：保持原值
      } finally {
        choosing = false;
      }
    });
    fields.append(timingRow);

    // 起始日计法只对纪念日正计时生效：倒计时隐藏该项，切回正计时时恢复原选择
    const startRow = ntEl("nt-row", "field-row start-row");
    const startMain = el("span", "field-main");
    const startIcon = el("span", "field-icon");
    startIcon.append(iconEl("flag", 20));
    startMain.append(startIcon, el("span", "field-label", t("startDayOne")));
    const startSwitch = ntEl("nt-switch", "start-switch") as HTMLInputElement;
    startSwitch.slot = "end";
    startSwitch.checked = draft.startDayOne;
    startSwitch.setAttribute("aria-label", t("startDayOne"));
    startSwitch.addEventListener("change", () => {
      draft.startDayOne = startSwitch.checked;
      updateSummary();
    });
    startRow.append(startMain, startSwitch);
    fields.append(startRow);
    startRowRef = startRow;
  }
  function syncStartRow() {
    if (startRowRef) startRowRef.hidden = draft.timing !== "up";
  }
  function syncTimingRow() {
    if (!timingRow) return;
    const show = draft.repeat === "yearly";
    timingRow.hidden = !show;
    if (!show && draft.timing !== "up") {
      draft.timing = "up";
      if (timingValue) timingValue.textContent = t("timingUp");
    }
    syncStartRow();
  }
  syncTimingRow();

  // ---- 提醒：多选当天 / 提前 1、3、7 天；全部取消即不提醒。时间与总开关在设置页配置 ----
  const remindRow = ntEl("nt-row", "field-row remind-row");
  const remindInner = el("div", "remind-inner");
  const remindHead = el("div", "remind-head");
  const remindMain = el("span", "field-main");
  const remindIcon = el("span", "field-icon");
  remindIcon.append(iconEl("bell", 20));
  remindMain.append(remindIcon, el("span", "field-label", t("remind")));
  const remindMeta = el("span", "remind-meta", t("remind"));
  const updateRemindMeta = () => {
    if (!nt.context.can?.notify) remindMeta.textContent = t("remindFormUnsupported");
    else if (!savedRemindEnabled()) remindMeta.textContent = t("remindFormOff");
    else remindMeta.textContent = t("remindFormAt", { time: savedRemindTime() });
  };
  updateRemindMeta();
  remindHead.append(remindMain, remindMeta);
  const remindChoices = el("div", "remind-choices");
  const offsetButtons: HTMLButtonElement[] = [];
  const makeChoice = (cls: string) => {
    const b = el("button", `remind-choice ${cls}`);
    b.type = "button";
    return b;
  };
  for (const offset of REMIND_OFFSETS) {
    const b = makeChoice("remind-choice-day");
    b.dataset.offset = String(offset);
    b.textContent = remindChipLabel(offset);
    b.addEventListener("click", () => {
      const cur = draft.remind;
      draft.remind = normalizeRemind(cur.includes(offset) ? cur.filter((x) => x !== offset) : [...cur, offset]);
      checkpoint();
      syncRemind();
    });
    offsetButtons.push(b);
    remindChoices.append(b);
  }
  const noneBtn = makeChoice("remind-choice-none");
  noneBtn.textContent = t("remindChipNone");
  noneBtn.addEventListener("click", () => {
    draft.remind = [];
    checkpoint();
    syncRemind();
  });
  remindChoices.append(noneBtn);
  function syncRemind() {
    for (const b of offsetButtons) {
      const offset = Number(b.dataset.offset) as RemindOffset;
      const on = draft.remind.includes(offset);
      b.classList.toggle("selected", on);
      b.setAttribute("aria-pressed", String(on));
    }
    const off = draft.remind.length === 0;
    noneBtn.classList.toggle("selected", off);
    noneBtn.setAttribute("aria-pressed", String(off));
  }
  syncRemind();
  remindInner.append(remindHead, remindChoices);
  remindRow.append(remindInner);
  fields.append(remindRow);

  // ---- 备注：可选的多行文字，展示在详情页底部 ----
  const noteCard = el("div", "note-card");
  const noteHead = el("div", "note-head");
  noteHead.append(iconEl("book-open", 16), el("span", undefined, t("note")));
  const noteInput = el("textarea", "note-input") as HTMLTextAreaElement;
  noteInput.rows = 4;
  noteInput.maxLength = 200;
  noteInput.value = draft.note;
  noteInput.placeholder = t("notePlaceholder");
  noteInput.setAttribute("aria-label", t("note"));
  // 备注随内容自动增高（默认约四行，超过上限后在框内滚动），避免多行内容只露出一两行
  const syncNoteHeight = () => {
    noteInput.style.height = "auto";
    const max = 236;
    noteInput.style.height = `${Math.min(noteInput.scrollHeight, max)}px`;
    noteInput.style.overflowY = noteInput.scrollHeight > max ? "auto" : "hidden";
  };
  noteInput.addEventListener("input", () => {
    draft.note = noteInput.value;
    checkpoint();
    syncNoteHeight();
  });
  noteCard.append(noteHead, noteInput);
  page.append(fields, noteCard, errDate, errSubmit);

  // ---- 操作按钮随表单内容排布（同 NextTodo .actions）：取消靠左、保存靠右 ----
  const actions = el("div", "dialog-actions");
  const cancel = ntEl("nt-button", "d-cancel");
  cancel.setAttribute("variant", "text");
  cancel.textContent = t("cancel");
  cancel.addEventListener("click", () => discard());
  actions.append(cancel);
  const saveButton = ntEl("nt-button", "d-save");
  saveButton.textContent = t("save");
  saveButton.addEventListener("click", () => void commit());
  actions.append(saveButton);
  page.append(actions);
  if (opts.saveError) {
    hero.after(errSubmit);
    setError(errSubmit, t(opts.saveError));
  }

  body.append(page);
  sheet.tabIndex = -1;
  document.body.append(sheet);
  syncNameHeight();
  syncNoteHeight();
  const onResize = () => {
    syncNameHeight();
    syncNoteHeight();
  };
  window.addEventListener("resize", onResize);
  // 新建时不自动聚焦名称输入框，避免移动端一打开表单就弹出输入法

  function discard() {
    void finish({ kind: "discard", draft: entryEditKey(draft) === initialKey ? null : { ...draft } });
  }

  function commit() {
    if (busy || closed || choosing || pickerOpen()) return;
    clearErrors();
    if (!draft.name.trim()) {
      setError(errName, t("nameRequired"));
      nameInput.setAttribute("aria-invalid", "true");
      nameInput.focus();
      return;
    }
    if (!isValidEntryDate(draft)) {
      setError(errDate, t("dateRequired"));
      return;
    }
    void finish({ kind: "submit", draft: { ...draft } });
  }

  async function finish(result: FormCloseResult) {
    if (busy || closed) return;
    busy = true;
    sheet.focus({ preventScroll: true });
    body.inert = true;
    saveButton.setAttribute("disabled", "");
    saveButton.setAttribute("aria-busy", "true");
    try {
      await opts.onClose(result);
      closed = true;
      document.removeEventListener("keydown", onEscape, true);
      window.removeEventListener("resize", onResize);
    } catch {
      busy = false;
      body.inert = false;
      saveButton.removeAttribute("disabled");
      saveButton.removeAttribute("aria-busy");
      setError(errSubmit, t("formCloseFailed"));
      errSubmit.focus();
    }
  }

  return {
    back() {
      if (busy || closed || choosing) return;
      if (pickerOpen()) {
        closePicker();
        return;
      }
      if (iconSheet.classList.contains("open")) {
        closeIconSheet(true);
        return;
      }
      discard();
    },
  };
}
