/**
 * 提醒时间选择器：贴合插件现有 sheet 弹层与 nt-row 设计语言的双列滚轮。
 * 只用 --nt-* 主题变量与 NextTodo 文案；点击遮罩 / Esc / 取消关闭，确定回传 "HH:MM"。
 * 与宿主无关，便于在浏览器里做交互与视觉回归。
 */

import { el } from "./dom";
import { t } from "./i18n";
import { HOURS, MINUTES, pad2, clampIndex, formatTime, indexFromScroll, normalizeTime, parseTime, scrollFromIndex } from "./time";
import { iconEl } from "./icons";

const ITEM_H = 44;
/** 上下各留 2 项空白，让首尾项也能滚到中央高亮位。 */
const PAD_ITEMS = 2;

interface Wheel {
  host: HTMLElement;
  values: readonly number[];
  index: number;
  mark(i: number): void;
  scrollToIndex(i: number, smooth?: boolean): void;
}

/** 一列滚轮：可点击选项，也可滚动，滚动停下后吸附到最接近的项。 */
function buildWheel(values: readonly number[], index: number, label: string, onIndex: () => void): Wheel {
  const host = el("div", "time-wheel");
  host.setAttribute("role", "listbox");
  host.setAttribute("aria-label", label);

  const padTop = el("div", "time-wheel-pad");
  padTop.style.height = `${PAD_ITEMS * ITEM_H}px`;
  host.append(padTop);

  const items: HTMLButtonElement[] = [];
  values.forEach((v, i) => {
    const b = el("button", "time-wheel-item") as HTMLButtonElement;
    b.type = "button";
    b.setAttribute("role", "option");
    b.dataset.index = String(i);
    b.textContent = pad2(v);
    b.style.height = `${ITEM_H}px`;
    b.addEventListener("click", () => wheel.scrollToIndex(i, true));
    host.append(b);
    items.push(b);
  });

  const padBottom = el("div", "time-wheel-pad");
  padBottom.style.height = `${PAD_ITEMS * ITEM_H}px`;
  host.append(padBottom);

  const mark = (i: number) => {
    wheel.index = clampIndex(i, values.length);
    items.forEach((b, k) => {
      const on = k === wheel.index;
      b.classList.toggle("selected", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
  };

  const scrollToIndex = (i: number, smooth = false) => {
    const j = clampIndex(i, values.length);
    mark(j);
    host.scrollTo({ top: scrollFromIndex(j, ITEM_H), behavior: smooth ? "smooth" : "auto" });
    onIndex();
  };

  const wheel: Wheel = { host, values, index, mark, scrollToIndex };

  // 滚动停下后吸附（合并连续 scroll 事件，避免抖动）
  let settle = 0;
  host.addEventListener("scroll", () => {
    window.clearTimeout(settle);
    settle = window.setTimeout(() => {
      const i = indexFromScroll(host.scrollTop, ITEM_H, values.length);
      mark(i);
      const target = scrollFromIndex(i, ITEM_H);
      if (Math.abs(host.scrollTop - target) > 0.5) host.scrollTo({ top: target });
      onIndex();
    }, 90);
  }, { passive: true });

  mark(index);
  // 首帧定位到当前值（布局完成后才有正确的滚动范围）
  window.requestAnimationFrame(() => {
    host.scrollTop = scrollFromIndex(index, ITEM_H);
  });
  return wheel;
}

export interface TimePickerOptions {
  /** 当前值 "HH:MM"；非法值回退 09:00。 */
  value: string;
  /** 标题文案。 */
  title: string;
}

/**
 * 打开时间选择器，返回 Promise<string | null>：确定为规范化的 "HH:MM"，取消或关闭为 null。
 * 弹层附加到 document.body，与表单 sheet 保持一致。
 */
export function openTimePicker(opts: TimePickerOptions): Promise<string | null> {
  const [startH, startM] = parseTime(normalizeTime(opts.value));

  return new Promise<string | null>((resolve) => {
    const overlay = el("div", "overlay time-picker-overlay");
    const sheet = el("section", "sheet time-picker-sheet");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    sheet.setAttribute("aria-label", opts.title);

    let done = false;
    const finish = (value: string | null) => {
      if (done) return;
      done = true;
      document.removeEventListener("keydown", onKey, true);
      overlay.classList.add("closing");
      window.setTimeout(() => overlay.remove(), 140);
      resolve(value);
    };

    const head = el("div", "sheet-head");
    head.append(el("h2", "sheet-title", opts.title));
    const closeBtn = el("button", "sheet-close");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", t("close"));
    closeBtn.append(iconEl("x", 20));
    closeBtn.addEventListener("click", () => finish(null));
    head.append(closeBtn);
    sheet.append(head);

    const body = el("div", "time-picker-body");

    // 顶部实时读数：大号数字，跟随主题文字色
    const readout = el("div", "time-readout");
    const readoutHour = el("span", "time-readout-num");
    const readoutMin = el("span", "time-readout-num");
    readout.append(readoutHour, el("span", "time-readout-colon", ":"), readoutMin);
    body.append(readout);

    const syncReadout = () => {
      readoutHour.textContent = pad2(HOURS[hourWheel.index]);
      readoutMin.textContent = pad2(MINUTES[minWheel.index]);
    };

    const wheelsWrap = el("div", "time-wheels");
    const highlight = el("div", "time-highlight");
    highlight.setAttribute("aria-hidden", "true");
    wheelsWrap.append(highlight);

    const hourWheel = buildWheel(HOURS, startH, t("timeHour"), syncReadout);
    const minWheel = buildWheel(MINUTES, startM, t("timeMinute"), syncReadout);
    hourWheel.host.classList.add("time-wheel-hour");
    minWheel.host.classList.add("time-wheel-minute");
    const sep = el("span", "time-wheel-sep", ":");
    sep.setAttribute("aria-hidden", "true");
    wheelsWrap.append(hourWheel.host, sep, minWheel.host);
    body.append(wheelsWrap);

    const labels = el("div", "time-wheel-labels");
    labels.append(el("span", "time-wheel-label", t("timeHour")), el("span", "time-wheel-label", t("timeMinute")));
    body.append(labels);

    const actions = el("div", "time-picker-actions");
    const cancel = el("button", "time-picker-cancel") as HTMLButtonElement;
    cancel.type = "button";
    cancel.textContent = t("cancel");
    cancel.addEventListener("click", () => finish(null));
    const confirm = el("button", "time-picker-confirm") as HTMLButtonElement;
    confirm.type = "button";
    confirm.textContent = t("save");
    confirm.addEventListener("click", () => finish(formatTime(HOURS[hourWheel.index], MINUTES[minWheel.index])));
    actions.append(cancel, confirm);
    body.append(actions);

    sheet.append(body);
    overlay.append(sheet);

    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        finish(null);
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        finish(formatTime(HOURS[hourWheel.index], MINUTES[minWheel.index]));
      } else if (ev.key === "ArrowUp" || ev.key === "ArrowDown") {
        const step = ev.key === "ArrowUp" ? -1 : 1;
        const active = hourWheel.host.contains(document.activeElement) ? hourWheel : minWheel;
        active.scrollToIndex(active.index + step, true);
        ev.preventDefault();
      }
    };

    overlay.addEventListener("click", (ev) => {
      if (ev.target === overlay) finish(null);
    });
    overlay.addEventListener("pointerdown", (ev) => {
      if (ev.target === overlay) ev.preventDefault();
    });
    document.addEventListener("keydown", onKey, true);
    document.body.append(overlay);
    sheet.tabIndex = -1;
    sheet.focus({ preventScroll: true });
    syncReadout();
  });
}
