/** 十二星座：日期区间、专属色、元素归属与中英文名，用于生日条目的星座徽章。
 * 符号在 icons.ts 中自绘（zodiac-*），不依赖字体里的 ♈–♓，避免不同平台渲染成彩色 emoji 或缺字。 */

import { lang } from "./i18n";

export type ZodiacElement = "fire" | "earth" | "air" | "water";

export interface Zodiac {
  id: string;
  /** 起始日期 [月, 日]（含），结束为下一个星座起始日的前一天 */
  start: [number, number];
  /** 徽章主色（压深一档，保证白字对比度） */
  color: string;
  element: ZodiacElement;
  /** [中文名, 英文名] */
  name: [string, string];
}

/** 按起始日期升序排列（1/20 水瓶起）；1/1–1/19 的摩羯区间跨年在末尾兜底。 */
export const ZODIACS: Zodiac[] = [
  { id: "aquarius", start: [1, 20], color: "#238F9E", element: "air", name: ["水瓶座", "Aquarius"] },
  { id: "pisces", start: [2, 19], color: "#5468D8", element: "water", name: ["双鱼座", "Pisces"] },
  { id: "aries", start: [3, 21], color: "#D9482F", element: "fire", name: ["白羊座", "Aries"] },
  { id: "taurus", start: [4, 20], color: "#2C9363", element: "earth", name: ["金牛座", "Taurus"] },
  { id: "gemini", start: [5, 21], color: "#C98A1B", element: "air", name: ["双子座", "Gemini"] },
  { id: "cancer", start: [6, 22], color: "#3A86D6", element: "water", name: ["巨蟹座", "Cancer"] },
  { id: "leo", start: [7, 23], color: "#E07A1F", element: "fire", name: ["狮子座", "Leo"] },
  { id: "virgo", start: [8, 23], color: "#6F9145", element: "earth", name: ["处女座", "Virgo"] },
  { id: "libra", start: [9, 23], color: "#D45E8C", element: "air", name: ["天秤座", "Libra"] },
  { id: "scorpio", start: [10, 24], color: "#9B3358", element: "water", name: ["天蝎座", "Scorpio"] },
  { id: "sagittarius", start: [11, 23], color: "#7C4FD0", element: "fire", name: ["射手座", "Sagittarius"] },
  { id: "capricorn", start: [12, 22], color: "#4E617E", element: "earth", name: ["摩羯座", "Capricorn"] },
];

/** 按公历月日判定星座；传入的日期无效时返回摩羯座。 */
export function zodiacOf(date: Date): Zodiac {
  const md = Number.isFinite(date.getTime()) ? (date.getMonth() + 1) * 100 + date.getDate() : 101;
  let found = ZODIACS[ZODIACS.length - 1];
  for (const z of ZODIACS) {
    if (md >= z.start[0] * 100 + z.start[1]) found = z;
  }
  return found;
}

/** 当前语言的星座名。 */
export function zodiacName(z: Zodiac): string {
  return lang() === "zh" ? z.name[0] : z.name[1];
}
