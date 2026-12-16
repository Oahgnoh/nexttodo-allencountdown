/**
 * 一天中时刻的纯逻辑：解析、规范化、列选项与索引换算。
 * 不依赖 DOM 或 nt，后台页与设置页组件共用，也便于单元测试。
 */

/** 老用户未设置过或输入被清空时的默认时刻。 */
export const DEFAULT_TIME = "09:00";

/** 小时 0-23、分钟 0-59，滚轮列的数据来源。 */
export const HOURS: readonly number[] = Array.from({ length: 24 }, (_, i) => i);
export const MINUTES: readonly number[] = Array.from({ length: 60 }, (_, i) => i);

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

export function formatTime(h: number, min: number): string {
  return `${pad2(h)}:${pad2(min)}`;
}

/** 把滚轮的滚动位置换算成最接近的选项下标，并夹在合法范围内。 */
export function indexFromScroll(scrollTop: number, itemHeight: number, length: number): number {
  if (itemHeight <= 0 || length <= 0) return 0;
  const i = Math.round(scrollTop / itemHeight);
  return Math.min(length - 1, Math.max(0, i));
}

export function scrollFromIndex(index: number, itemHeight: number): number {
  return index * itemHeight;
}

/** 边界夹紧，用于键盘与逐项步进，避免越界。 */
export function clampIndex(index: number, length: number): number {
  return Math.min(length - 1, Math.max(0, index));
}
