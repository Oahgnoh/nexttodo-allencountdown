/** 条目日期在卡片、设置等处的统一展示：农历条目显示农历（带年份），其余显示公历短日期。 */

import { type Entry, isLunarEntry, parseDate } from "./model";
import { formatShortDate, lunarLabelWithYear } from "./i18n";
import { solarToLunar } from "./lunar";

export function entryDateLabel(e: Entry): string {
  const base = parseDate(e.date);
  if (isLunarEntry(e) && e.lunar) {
    const l = solarToLunar(base);
    return lunarLabelWithYear(e.lunar, l?.year ?? base.getFullYear());
  }
  return formatShortDate(base);
}
