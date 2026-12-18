/** 生日条目的星座徽章：星座专属色的彩色胶囊（符号圆底 + 星座名）。
 * 只在置顶卡片与详情页展示，并跟随「使用徽章」总开关；普通列表项不展示。 */

import type { Entry } from "./model";
import { isValidDate, parseDate } from "./model";
import { el } from "./dom";
import { iconEl } from "./icons";
import { zodiacName, zodiacOf } from "./zodiac";

/** 生成星座徽章；非生日或日期无效时返回 null。 */
export function zodiacPill(entry: Entry): HTMLElement | null {
  if (entry.type !== "birthday" || !isValidDate(entry.date)) return null;
  const z = zodiacOf(parseDate(entry.date));
  const pill = el("span", "zodiac-pill");
  pill.style.setProperty("--z", z.color);
  pill.dataset.zodiac = z.id;
  const sym = el("span", "zodiac-sym");
  sym.setAttribute("aria-hidden", "true");
  sym.append(iconEl(`zodiac-${z.id}`, 11));
  pill.append(sym, document.createTextNode(zodiacName(z)));
  return pill;
}
