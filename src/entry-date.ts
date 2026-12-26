/** 条目日期在卡片、设置等处的统一展示：农历条目显示农历（带年份），其余显示公历短日期。 */

import { type Entry, isLunarEntry, isYearlessBirthday, parseDate } from "./model";
import { formatShortDate, lang, lunarDayName, lunarLabelWithYear, lunarMonthName, solarMonthOption } from "./i18n";
import { solarToLunar } from "./lunar";

export function entryDateLabel(e: Entry): string {
  if (isYearlessBirthday(e)) {
    const [month, day] = e.date.split("-").map(Number);
    if (e.lunar) return lang() === "zh"
      ? `农历 ${lunarMonthName(month, e.lunar.leap)}${lunarDayName(day)}`
      : `Lunar ${e.lunar.leap ? "leap " : ""}${month}/${day}`;
    return lang() === "zh" ? `${month}月${day}日` : `${solarMonthOption(month)} ${day}`;
  }
  const base = parseDate(e.date);
  if (isLunarEntry(e) && e.lunar) {
    const l = solarToLunar(base);
    return lunarLabelWithYear(e.lunar, l?.year ?? base.getFullYear());
  }
  return formatShortDate(base);
}
