import {
  BADGE_TONES,
  ENTRY_COLORS,
  ICON_SHAPES,
  type Entry,
  type EntryType,
  type Repeat,
  type Timing,
  ageOf,
  cardDisplayOf,
  defaultIcon,
  isValidDate,
  newEntry,
  normalizeBadge,
  normalizeColor,
  normalizeShape,
  parseDate,
  saveEntry,
  todayStart,
} from "./model";
import { formatFormDate, iconLabel, previewText, repeatLabel, t } from "./i18n";
import { ENTRY_ICONS, iconEl, normalizeIcon } from "./icons";
import { cap, el, ntEl } from "./dom";
import { savedShape, saveShape } from "./prefs";
import { stampBadge } from "./badge";
import { savedUseBadge } from "./prefs";

const REPEATS: Repeat[] = ["none", "daily", "weekly", "monthly", "yearly"];
const ANNIVERSARY_REPEATS: Repeat[] = ["none", "yearly"];

export interface FormCloseResult {
  /** 保存成功后的条目。 */
  saved?: Entry;
  /** 取消时若有未保存改动，带回草稿用于底部撤销恢复。 */
  discarded?: Entry;
}

export interface FormSheetOptions {
  entry: Entry | null;
  presetType?: EntryType;
  /** 从底部撤销恢复时带回的草稿，优先于 entry / 新建默认值。 */
  initialDraft?: Entry;
  nextOrder(): number;
  /** 关闭时回调：保存返回保存后的条目，放弃改动时带回草稿。 */
  onClose(result: FormCloseResult | null): void;
}

export interface FormSheet {
  /** 由外部（返回手势、Esc）关闭浮层。 */
  close(): void;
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

/**
 * 新建 / 编辑浮层：盖在插件页面（iframe 区域）底部，背景主页仍然可见。
 * 宿主的顶部标题栏在 iframe 之外、插件无法覆盖，所以这里不再画整窗遮罩，
 * 只让面板带自身投影浮起，避免出现「只有下半截变暗」的断层。
 */
/** 表单可编辑字段的快照：用于判断用户是否改过内容，避免误关时静默丢失。 */
function fieldKey(e: Entry): string {
  return JSON.stringify([e.name, e.note, e.date, e.type, e.repeat, e.timing, e.icon, e.color, e.shape, e.badge]);
}

export function showForm(opts: FormSheetOptions): FormSheet {
  const isNew = !opts.entry;
  const draft: Entry = opts.initialDraft
    ? { ...opts.initialDraft }
    : opts.entry
      ? { ...opts.entry }
      : newEntry(opts.presetType ?? "anniversary", opts.nextOrder());
  draft.icon = normalizeIcon(draft.icon || "", defaultIcon(draft.type));
  draft.color = normalizeColor(draft.color, draft.type);
  draft.shape = isNew ? savedShape() : normalizeShape(draft.shape);
  draft.badge = normalizeBadge(draft.badge);
  const title = t(isNew ? `create${cap(draft.type)}` : `edit${cap(draft.type)}`);

  let busy = false;
  let closed = false;

  const overlay = el("div", "overlay form-overlay");
  const sheet = el("section", "sheet form-sheet");
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  sheet.setAttribute("aria-label", title);

  const head = el("div", "sheet-head");
  head.append(el("h2", "sheet-title", title));
  const closeBtn = el("button", "sheet-close");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", t("close"));
  closeBtn.append(iconEl("x", 20));
  // 保存中不允许关闭，避免写入完成时界面已换回主页、结果丢失
  closeBtn.addEventListener("click", () => {
    if (!busy) finish(null);
  });
  head.append(closeBtn);
  sheet.append(head);

  const body = el("div", "sheet-body");
  sheet.append(body);
  overlay.append(sheet);

  const page = el("div", "edit-page");

  const errName = el("div", "form-error");
  errName.setAttribute("role", "alert");
  errName.hidden = true;
  const errDate = el("div", "form-error");
  errDate.setAttribute("role", "alert");
  errDate.hidden = true;
  const errSubmit = el("div", "form-error");
  errSubmit.setAttribute("role", "alert");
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
    if (ev.key === "Escape" && iconSheet.classList.contains("open")) {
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

  const dateField = buildRow("date-row", "calendar", "date", formatFormDate(parseDate(draft.date)));
  const dateRow = dateField.row;
  const dateValue = dateField.val;
  dateRow.setAttribute("aria-haspopup", "dialog");
  fields.append(dateRow);

  // 生日 / 纪念日：卡片与详情页的周年徽章可选金属配色（香槟 / 冷银 / 蜜桃 / 白瓷）
  if (savedUseBadge() && (draft.type === "birthday" || draft.type === "anniversary")) {
    const badgeRow = ntEl("nt-row", "field-row badge-row");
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

  let dateBusy = false;
  dateRow.addEventListener("click", async () => {
    if (dateBusy) return;
    if (iconSheet.classList.contains("open")) closeIconSheet();
    dateBusy = true;
    try {
      const picked = await nt.ui.pickDate();
      if (picked && isValidDate(picked)) {
        draft.date = picked;
        dateValue.textContent = formatFormDate(parseDate(picked));
        updateSummary();
        if (!errDate.hidden) {
          errDate.hidden = true;
          errDate.textContent = "";
        }
      }
    } catch {
      // 设备不支持或取消：保持原日期
    } finally {
      dateBusy = false;
    }
  });

  // 计时方式行先占位声明，供「重复」变更时联动显隐
  let timingRow: HTMLElement | undefined;
  let timingValue: HTMLElement | undefined;

  // 生日固定每年重复；纪念日只在「不重复 / 每年（周年）」间选择；倒数日支持全部周期。
  if (draft.type !== "birthday") {
    const repeats = draft.type === "anniversary" ? ANNIVERSARY_REPEATS : REPEATS;
    const repeatField = buildRow("repeat-row", "refresh-cw", "repeat", repeatLabel(draft.repeat, draft.type));
    const repeatRow = repeatField.row;
    const repeatValue = repeatField.val;
    repeatRow.setAttribute("aria-haspopup", "menu");

    let repeatBusy = false;
    repeatRow.addEventListener("click", async () => {
      if (repeatBusy) return;
      if (iconSheet.classList.contains("open")) closeIconSheet();
      repeatBusy = true;
      try {
        const picked = await nt.ui.choose(
          repeats.map((r) => ({ value: r, label: repeatLabel(r, draft.type) })),
          { at: repeatRow, value: draft.repeat },
        );
        if (picked) {
          draft.repeat = picked as Repeat;
          repeatValue.textContent = repeatLabel(picked, draft.type);
          syncTimingRow();
          updateSummary();
        }
      } catch {
        // 取消或不可用：保持原值
      } finally {
        repeatBusy = false;
      }
    });
    fields.append(repeatRow);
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
    let timingBusy = false;
    timingRow.addEventListener("click", async () => {
      if (timingBusy) return;
      if (iconSheet.classList.contains("open")) closeIconSheet();
      timingBusy = true;
      try {
        const picked = await nt.ui.choose(
          timings.map((tm) => ({ value: tm, label: t(`timing${cap(tm)}`) })),
          { at: timingRow!, value: draft.timing },
        );
        if (picked) {
          draft.timing = picked as Timing;
          if (timingValue) timingValue.textContent = t(`timing${cap(picked)}`);
        }
      } catch {
        // 取消或不可用：保持原值
      } finally {
        timingBusy = false;
      }
    });
    fields.append(timingRow);
  }
  function syncTimingRow() {
    if (!timingRow) return;
    const show = draft.repeat === "yearly";
    timingRow.hidden = !show;
    // 宿主按 :last-of-type 给字段组最后一行圆角；隐藏的计时方式行仍占最后位置，需手动补上底部圆角
    fields.classList.toggle("timing-hidden", !show);
    if (!show && draft.timing !== "up") {
      draft.timing = "up";
      if (timingValue) timingValue.textContent = t("timingUp");
    }
  }
  syncTimingRow();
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
    syncNoteHeight();
  });
  noteCard.append(noteHead, noteInput);
  page.append(fields, noteCard, errDate, errSubmit);

  // ---- 操作按钮随表单内容排布（同 NextTodo .actions）：取消靠左、保存靠右 ----
  const actions = el("div", "dialog-actions");
  const cancel = ntEl("nt-button", "d-cancel");
  cancel.setAttribute("variant", "text");
  cancel.textContent = t("cancel");
  cancel.addEventListener("click", () => {
    if (!busy) finish(null);
  });
  actions.append(cancel);
  const saveButton = ntEl("nt-button", "d-save");
  saveButton.textContent = t("save");
  saveButton.addEventListener("click", () => void commit());
  actions.append(saveButton);
  page.append(actions);

  body.append(page);
  sheet.tabIndex = -1;
  document.body.append(overlay);
  document.body.classList.add("form-open");
  sheet.focus({ preventScroll: true });
  syncNameHeight();
  syncNoteHeight();
  const onResize = () => {
    syncNameHeight();
    syncNoteHeight();
  };
  window.addEventListener("resize", onResize);
  // 所有初始控件与归一化完成后再取快照，保证「未改动」判断准确
  const initialKey = fieldKey(draft);

  // 新建时不自动聚焦名称输入框，避免移动端一打开表单就弹出输入法

  // 点击面板外的透明区域取消（不穿透点击下层列表）
  overlay.addEventListener("click", (ev) => {
    if (ev.target === overlay && !busy) finish(null);
  });
  overlay.addEventListener("pointerdown", (ev) => {
    if (ev.target === overlay) ev.preventDefault();
  });

  function finish(result: FormCloseResult | null) {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onEscape, true);
    window.removeEventListener("resize", onResize);
    overlay.remove();
    document.body.classList.remove("form-open");
    // 取消时若有未保存改动，把草稿交回主页显示「恢复」撤销条，避免误触遮罩 / × 丢内容
    const out = result ?? (fieldKey(draft) !== initialKey ? { discarded: { ...draft } } : null);
    opts.onClose(out);
  }

  async function commit() {
    if (busy || closed) return;
    clearErrors();
    const name = draft.name.trim();
    if (!name) {
      setError(errName, t("nameRequired"));
      nameInput.setAttribute("aria-invalid", "true");
      nameInput.focus();
      return;
    }
    if (!isValidDate(draft.date)) {
      setError(errDate, t("dateRequired"));
      return;
    }
    busy = true;
    draft.note = draft.note.trim();
    saveButton.setAttribute("disabled", "");
    saveButton.setAttribute("aria-busy", "true");
    try {
      draft.name = name;
      if (draft.type === "birthday") draft.repeat = "yearly";
      if (draft.type === "anniversary" && draft.repeat !== "yearly") {
        draft.repeat = "none";
        draft.timing = "up";
      }
      await saveEntry(draft);
      finish({ saved: draft });
    } catch {
      setError(errSubmit, t("saveFailed"));
    } finally {
      busy = false;
      saveButton.removeAttribute("disabled");
      saveButton.removeAttribute("aria-busy");
    }
  }

  return {
    close() {
      if (!busy) finish(null);
    },
  };
}
