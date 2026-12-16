/**
 * 一天中时刻的纯逻辑：解析与规范化。
 * 不依赖 DOM 或 nt，后台页与设置页共用，也便于单元测试。
 */

/** 老用户未设置过或输入被清空时的默认时刻。 */
export const DEFAULT_TIME = "09:00";

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** 把 "HH:MM" 拆成时、分；非法值回退到默认 09:00。 */
export function parseTime(raw: unknown): [number, number] {
  if (typeof raw === "string") {
    const m = /^(\d{1,2}):(\d{2})$/.exec(raw);
    if (m) {
      const h = Number(m[1]);
      const min = Number(m[2]);
      if (h >= 0 && h <= 23 && min >= 0 && min <= 59) return [h, min];
    }
  }
  return [9, 0];
}

/** 规范化成 "HH:MM"，非法值回退 09:00。 */
export function normalizeTime(raw: unknown): string {
  const [h, min] = parseTime(raw);
  return `${pad2(h)}:${pad2(min)}`;
}
