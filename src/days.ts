/** 面板与全部列表共用的天数展示：今天显示「今天」，其余数字 + 单位。 */

import type { Display } from "./model";
import { dayUnit, t } from "./i18n";
import { el } from "./dom";

export function daysEl(d: Display): HTMLElement {
  const box = el("span", "days");
  if (!d.number) {
    box.append(el("span", "days-today", t("today")));
    return box;
  }
  box.append(el("b", undefined, d.number), el("span", "days-unit", dayUnit(d.number)));
  return box;
}
