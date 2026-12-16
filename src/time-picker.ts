/**
 * 提醒时间选择器：简洁的居中浮窗，贴合 NextTodo 的卡片与选项菜单语言。
 * - 大号读数的时、分可点，调宿主 nt.ui.choose 原生菜单精确选择，与 APP 其它选择一致；
 * - 常用时间一键选定（无需再点确定）；
 * - 只用 --nt-* 主题变量，Esc / 遮罩 / 取消返回 null，确定或快捷时间回传 "HH:MM"。
 */

import { el } from "./dom";
import { t } from "./i18n";
import { HOURS, MINUTES, QUICK_TIMES, formatTime, normalizeTime, pad2, parseTime } from "./time";
import { iconEl } from "./icons";

export interface TimePickerOptions {
  /** 当前值 "HH:MM"；非法值回退 09:00。 */
  value: string;
  /** 标题文案。 */
  title: string;
}

/** 打开时间选择浮窗，返回 Promise<string | null>：选定则回 "HH:MM"，取消或关闭为 null。 */
export function openTimePicker(opts: TimePickerOptions): Promise<string | null> {
  const [startH, startM] = parseTime(normalizeTime(opts.value));
  let hour = startH;
  let minute = startM;

  return new Promise<string | null>((resolve) => {
    const overlay = el("div", "overlay time-picker-overlay");
    const dialog = el("section", "time-picker-dialog");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", opts.title);

    let done = false;
    const finish = (value: string | null) => {
      if (done) return;
      done = true;
      document.removeEventListener("keydown", onKey, true);
      overlay.classList.add("closing");
      window.setTimeout(() => overlay.remove(), 140);
      resolve(value);
    };

    const head = el("div", "time-picker-head");
    head.append(el("h2", "time-picker-title", opts.title));
    const closeBtn = el("button", "time-picker-close");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", t("close"));
    closeBtn.append(iconEl("x", 20));
    closeBtn.addEventListener("click", () => finish(null));
    head.append(closeBtn);
    dialog.append(head);

    // 大号读数：时、分各自是可点按钮，点击弹出宿主原生选项菜单
    const readout = el("div", "time-readout");
    const hourBtn = el("button", "time-readout-num") as HTMLButtonElement;
    const minBtn = el("button", "time-readout-num") as HTMLButtonElement;
    hourBtn.type = "button";
    minBtn.type = "button";
    readout.append(hourBtn, el("span", "time-readout-colon", ":"), minBtn);
    dialog.append(readout);
    dialog.append(el("p", "time-picker-hint", t("timePickerHint")));

    // 常用时间：点一下即选定并关闭
    const chips = el("div", "time-quick");
    const chipBtns: HTMLButtonElement[] = [];
    for (const time of QUICK_TIMES) {
      const chip = el("button", "time-quick-chip", time) as HTMLButtonElement;
      chip.type = "button";
      chip.dataset.time = time;
      chip.addEventListener("click", () => finish(time));
      chips.append(chip);
      chipBtns.push(chip);
    }
    dialog.append(chips);

    const sync = () => {
      hourBtn.textContent = pad2(hour);
      minBtn.textContent = pad2(minute);
      hourBtn.setAttribute("aria-label", `${t("timeHour")} ${pad2(hour)}`);
      minBtn.setAttribute("aria-label", `${t("timeMinute")} ${pad2(minute)}`);
      const current = formatTime(hour, minute);
      for (const chip of chipBtns) chip.classList.toggle("selected", chip.dataset.time === current);
    };

    // 精确选择：复用宿主原生菜单；连点只开一个，取消或失败都保持原值
    let picking = false;
    const pick = async (values: readonly number[], current: number, at: HTMLElement, apply: (v: number) => void) => {
      if (picking || done) return;
      picking = true;
      try {
        const chosen = await nt.ui.choose(
          values.map((v) => ({ value: String(v), label: pad2(v) })),
          { at, value: String(current) },
        );
        const v = chosen === null ? NaN : Number(chosen);
        if (!done && values.includes(v)) {
          apply(v);
          sync();
        }
      } catch (err) {
        console.warn("[countdown] 时间菜单打开失败", err);
      } finally {
        picking = false;
      }
    };
    hourBtn.addEventListener("click", () => void pick(HOURS, hour, hourBtn, (v) => { hour = v; }));
    minBtn.addEventListener("click", () => void pick(MINUTES, minute, minBtn, (v) => { minute = v; }));

    const actions = el("div", "time-picker-actions");
    const cancel = el("button", "time-picker-cancel") as HTMLButtonElement;
    cancel.type = "button";
    cancel.textContent = t("cancel");
    cancel.addEventListener("click", () => finish(null));
    const confirm = el("button", "time-picker-confirm") as HTMLButtonElement;
    confirm.type = "button";
    confirm.textContent = t("save");
    confirm.addEventListener("click", () => finish(formatTime(hour, minute)));
    actions.append(cancel, confirm);
    dialog.append(actions);

    overlay.append(dialog);

    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        finish(null);
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        finish(formatTime(hour, minute));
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
    dialog.tabIndex = -1;
    dialog.focus({ preventScroll: true });
    sync();
  });
}
