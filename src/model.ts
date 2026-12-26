/** 数据模型、本地日期计算与 nt.storage 读写。 */

import { normalizeIcon } from "./icons";
import {
  LUNAR_MAX_YEAR,
  LUNAR_MIN_YEAR,
  type LunarDate,
  lunarDaysOf,
  lunarLeapMonth,
  lunarToSolar,
  solarToLunar,
} from "./lunar";

export type EntryType = "anniversary" | "countdown" | "birthday";
export type Repeat = "none" | "daily" | "weekly" | "monthly" | "yearly";
/** 条目配色：5 个主题图表色 + 3 个由主题变量派生的颜色 + 黑白中性色；默认按类型取（纪念日橙、倒数日绿、生日紫）。 */
export type EntryColor = "blue" | "teal" | "green" | "orange" | "red" | "pink" | "purple" | "indigo" | "black" | "white";
/** 按色相环相邻排列：蓝 → 靛蓝 → 紫 → 粉 → 红 → 橙 → 绿 → 青，末尾为黑、白两枚中性色。 */
export const ENTRY_COLORS: EntryColor[] = ["blue", "indigo", "purple", "pink", "red", "orange", "green", "teal", "black", "white"];
/** 纪念日的展示方式：up 正计时（累计已过天数，默认），down 倒计时（距下一次周年）。 */
export type Timing = "up" | "down";
/** 图标底色形状：circle 圆形（默认），rounded 大圆角方形。 */
export type IconShape = "circle" | "rounded";
export const ICON_SHAPES: IconShape[] = ["circle", "rounded"];
/** 卡片与详情页周岁 / 周年徽章的配色：白瓷（默认）、香槟、冷银、蜜桃。 */
export type BadgeTone = "porcelain" | "gold" | "silver" | "peach";
export const BADGE_TONES: BadgeTone[] = ["porcelain", "gold", "silver", "peach"];

/** 每个日子可选的多档提醒：提前天数（0 为当天）。 */
export const REMIND_OFFSETS = [0, 1, 3, 7] as const;
export type RemindOffset = (typeof REMIND_OFFSETS)[number];

export interface Entry {
  id: string;
  type: EntryType;
  icon: string;
  color: EntryColor;
  shape: IconShape;
  name: string;
  note: string;
  /** 公历 YYYY-MM-DD；只记月日的生日按所选历法存 MM-DD，不补出生年。 */
  date: string;
  repeat: Repeat;
  timing: Timing;
  /** 纪念日正计时是否把起始日算作第 1 天；关闭时起始日为第 0 天。 */
  startDayOne: boolean;
  pinned: boolean;
  archived: boolean;
  badge: BadgeTone;
  /** 生日 / 每年纪念日按农历重复：有年份时由公历起始日得出农历年。 */
  lunar: LunarDate | null;
  /** 提醒档位：0 当天、1/3/7 提前天数；空数组为不提醒。 */
  remind: RemindOffset[];
  order: number;
  createdAt: number;
}

const PREFIX = "entry/";
/** 排序分组基准：未到/已过都排在即将到来之后，避免两类天数混排。 */
const PAST_BASE = 1_000_000;

function isEntry(v: unknown): v is Entry {
  if (!v || typeof v !== "object") return false;
  const e = v as Record<string, unknown>;
  return (
    typeof e.id === "string" &&
    typeof e.name === "string" &&
    typeof e.date === "string" &&
    (e.type === "anniversary" || e.type === "countdown" || e.type === "birthday") &&
    (!/^\d{2}-\d{2}$/.test(e.date) || isValidEntryDate(v as Entry))
  );
}

/** 读取所有条目；顺便把旧数据补成当前格式（旧 remind 字段与未知字段会被自然丢弃）。 */
export async function loadEntries(): Promise<Entry[]> {
  const keys = (await nt.storage.keys()).filter((key) => key.startsWith(PREFIX));
  // 并行读取，避免条目多时逐个等待造成 N+1 往返。
  const values = await Promise.all(keys.map((key) => nt.storage.get(key)));
  const entries: Entry[] = [];
  for (const raw of values) {
    if (isEntry(raw)) entries.push(migrate(raw));
  }
  entries.sort((a, b) => a.order - b.order);
  return entries;
}

/** 按键读取，不能把记录内错误的 ID 当成另一条记录来修改。 */
export async function loadEntry(id: string): Promise<Entry | null> {
  const raw = await nt.storage.get(PREFIX + id);
  if (raw === undefined) return null;
  const entry = normalizeEntry(raw);
  if (!entry || entry.id !== id) throw new Error("Invalid stored entry");
  return entry;
}

/** 把外部数据（备份导入）校验并迁移为当前格式；不符合条目结构时返回 null。 */
export function normalizeEntry(raw: unknown): Entry | null {
  return isEntry(raw) ? migrate(raw) : null;
}

function migrate(e: Entry): Entry {
  const today = todayStart();
  // 重复只对倒数日有意义：生日固定每年；纪念日只有「每年（周年）」与非重复两档。
  const repeat: Repeat =
    e.type === "birthday"
      ? "yearly"
      : e.type === "anniversary"
        ? e.repeat === "yearly" ? "yearly" : "none"
        : normalizeRepeat(e.repeat);
  const yearless = isYearlessBirthday(e);
  const date = yearless || isValidDate(e.date) ? e.date : dateStr(today);
  // 农历只对每年重复的生日与纪念日有意义
  const lunar = yearless
    ? (e.lunar ? { month: e.lunar.month, day: e.lunar.day, leap: e.lunar.leap } : null)
    : repeat === "yearly" && (e.type === "birthday" || e.type === "anniversary")
      ? normalizeLunar(e.lunar, parseDate(date))
      : null;
  return {
    id: e.id,
    type: e.type,
    icon: normalizeIcon(e.icon || "", defaultIcon(e.type)),
    color: normalizeColor(e.color, e.type),
    shape: normalizeShape(e.shape),
    name: e.name,
    note: typeof e.note === "string" ? e.note : "",
    // 旧数据或损坏数据兜底为今天，避免出现 NaN / 1900 年
    date,
    repeat,
    // 倒计时（距下一次周年）只对每年重复的纪念日有意义，其余一律归正计时
    timing: e.type === "anniversary" && repeat === "yearly" && e.timing === "down" ? "down" : "up",
    startDayOne: e.type === "anniversary" && (e as Partial<Entry>).startDayOne === true,
    pinned: e.pinned === true,
    archived: e.archived === true,
    badge: normalizeBadge(e.badge),
    lunar,
    remind: normalizeRemind((e as Partial<Entry>).remind),
    order: typeof e.order === "number" ? e.order : 0,
    createdAt: typeof e.createdAt === "number" ? e.createdAt : Date.now(),
  };
}

/** 提醒档位兜底：旧数据缺字段时默认当天提醒；显式空数组保留「不提醒」。 */
export function normalizeRemind(raw: unknown): RemindOffset[] {
  if (!Array.isArray(raw)) return [0];
  const kept = new Set<RemindOffset>();
  for (const v of raw) {
    if (typeof v === "number" && (REMIND_OFFSETS as readonly number[]).includes(v)) kept.add(v as RemindOffset);
  }
  return [...kept].sort((a, b) => a - b);
}

function normalizeRepeat(r: unknown): Repeat {
  return r === "daily" || r === "weekly" || r === "monthly" || r === "yearly" || r === "none" ? r : "none";
}

/** 农历字段校验与兜底：月 1–12、日 1–30；所选年份没有该闰月时退回平月，小月没有三十时取廿九。 */
function normalizeLunar(raw: unknown, base: Date): LunarDate | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const month = o.month;
  const day = o.day;
  if (typeof month !== "number" || typeof day !== "number" || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 30) return null;
  const l = solarToLunar(base);
  if (!l) return null;
  let leap = o.leap === true;
  if (leap && lunarLeapMonth(l.year) !== month) leap = false;
  const maxDay = leap ? lunarDaysOf(l.year, month, true) : lunarDaysOf(l.year, month, false);
  if (!maxDay) return null;
  return { month, day: Math.min(day, maxDay), leap };
}

/** v5 备注与归档；v6 徽章配色；v7 农历；v8 多档提醒；v9 起始日计法；v10 生日可只记月日。 */
export const ENTRY_SCHEMA = 10;

/** 写出存储时的字段清单集中在这里，避免 saveEntry 与 migrate 各维护一份。 */
function toStored(e: Entry) {
  return {
    v: ENTRY_SCHEMA,
    id: e.id,
    type: e.type,
    icon: e.icon,
    color: e.color,
    shape: e.shape,
    name: e.name,
    note: e.note,
    date: e.date,
    repeat: e.repeat,
    timing: e.timing,
    startDayOne: e.startDayOne === true,
    pinned: e.pinned,
    archived: e.archived,
    badge: normalizeBadge(e.badge),
    lunar: e.lunar ? { month: e.lunar.month, day: e.lunar.day, leap: e.lunar.leap } : null,
    remind: normalizeRemind(e.remind),
    order: e.order,
    createdAt: e.createdAt,
  };
}

/**
 * 宿主 storage 是「最后写入的设备胜出」，官方文档的错误码里有 conflict / too_fast，
 * 瞬时的写入冲突或过快是真实可能的（启动逻辑 start() 也为此做了重试）。保存是幂等的
 * ——同一个 id 覆盖写，重试不会重复建条目——所以对这类瞬时故障做短延迟重试，
 * 避免一次偶发抖动就直接把「添加失败」暴露给用户。非瞬时错误（forbidden / invalid 等）立即抛出。
 */
const WRITE_RETRIES = 3;
const WRITE_BACKOFF_MS = 120;
/** 测试可替换的等待函数，避免单测真的慢等。 */
let writeSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
/** 仅供测试注入等待实现；返回恢复原值的函数。 */
export function __setWriteSleep(fn: (ms: number) => Promise<void>): () => void {
  const prev = writeSleep;
  writeSleep = fn;
  return () => { writeSleep = prev; };
}

function isTransientWriteError(err: unknown): boolean {
  // 无 code（宿主偶发抛错）或有明确瞬时 code 的都值得重试；其余（权限/参数错误）不重试。
  const code = err && typeof err === "object" ? (err as { code?: unknown }).code : undefined;
  if (code === undefined || code === null) return true;
  return code === "conflict" || code === "too_fast" || code === "failed";
}

async function waitToRetryWrite(err: unknown, attempt: number): Promise<void> {
  if (attempt >= WRITE_RETRIES - 1 || !isTransientWriteError(err)) throw err;
  await writeSleep(WRITE_BACKOFF_MS * (attempt + 1));
}

export async function saveEntry(e: Entry): Promise<void> {
  const key = PREFIX + e.id;
  const value = toStored(e);
  for (let attempt = 0; ; attempt++) {
    try {
      await nt.storage.set(key, value);
      return;
    } catch (err) {
      await waitToRetryWrite(err, attempt);
    }
  }
}

// 历法、起始日期和重复/计时规则必须一起合并，避免组合出两边都没有选过的日程。
const EDIT_FIELDS = {
  name: ["name"], note: ["note"], schedule: ["type", "date", "lunar", "repeat", "timing", "startDayOne"],
  icon: ["icon"], color: ["color"], shape: ["shape"], badge: ["badge"], remind: ["remind"],
} as const satisfies Record<string, readonly (keyof Entry)[]>;

type EditField = keyof typeof EDIT_FIELDS;
const editFields = Object.keys(EDIT_FIELDS) as EditField[];

export function entryEditKey(entry: Entry): string {
  return JSON.stringify(editFields.flatMap((field) => EDIT_FIELDS[field].map((key) => entry[key])));
}

function fieldChanged(a: Entry, b: Entry, field: EditField): boolean {
  return EDIT_FIELDS[field].some((key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]));
}

function copyFields<K extends keyof Entry>(target: Entry, source: Entry, fields: readonly K[]) {
  for (const key of fields) target[key] = source[key];
}

type EditResult = { status: "saved"; entry: Entry } | { status: "missing" } | { status: "cancelled" };

/** 每次写入前重读本机已同步的数据。宿主没有原子条件写入，读写之间仍可能有并发变化。 */
export async function saveEditedEntry(
  base: Entry,
  draft: Entry,
  confirmConflicts: (fields: readonly EditField[]) => Promise<boolean>,
): Promise<EditResult> {
  const key = PREFIX + base.id;
  const changed = editFields.filter((field) => fieldChanged(base, draft, field));
  let approved: Entry | undefined;
  let attempt = 0;
  for (;;) {
    const latest = await loadEntry(base.id);
    if (!latest) return { status: "missing" };

    const pending = changed.filter((field) => fieldChanged(latest, draft, field));
    if (!pending.length) return { status: "saved", entry: latest };
    const conflicts = pending.filter((field) => fieldChanged(latest, base, field) &&
      (!approved || fieldChanged(latest, approved, field)));
    if (conflicts.length) {
      if (!await confirmConflicts(conflicts)) return { status: "cancelled" };
      approved = latest;
      // 用户确认期间可能又有更新或删除；只授权覆盖已经看到的冲突值。
      continue;
    }

    const entry = { ...latest };
    for (const field of pending) copyFields(entry, draft, EDIT_FIELDS[field]);
    try {
      await nt.storage.set(key, toStored(entry));
      return { status: "saved", entry };
    } catch (err) {
      await waitToRetryWrite(err, attempt++);
    }
  }
}

export async function removeEntry(id: string): Promise<void> {
  await nt.storage.remove(PREFIX + id);
}

export function defaultIcon(type: EntryType): string {
  return type === "birthday" ? "gift" : type === "countdown" ? "clock" : "heart";
}

/** 各类型原来的默认配色：确认旧数据迁移后外观与之前一致。 */
export function defaultColor(type: EntryType): EntryColor {
  return type === "birthday" ? "purple" : type === "countdown" ? "green" : "orange";
}

/** 配色兜底：缺失或未知值按类型取默认色。 */
export function normalizeColor(color: unknown, type: EntryType): EntryColor {
  return (ENTRY_COLORS as unknown[]).includes(color) ? (color as EntryColor) : defaultColor(type);
}

/** 形状兜底：缺失或未知值一律按圆形（旧数据保持原样）。 */
export function normalizeShape(shape: unknown): IconShape {
  return shape === "rounded" ? "rounded" : "circle";
}

/** 徽章配色兜底：缺失或未知值一律按默认的白瓷。 */
export function normalizeBadge(badge: unknown): BadgeTone {
  return (BADGE_TONES as unknown[]).includes(badge) ? (badge as BadgeTone) : "porcelain";
}

/** 生日强制按年循环，其余按用户设置。 */
export function effectiveRepeat(e: Entry): Repeat {
  return e.type === "birthday" ? "yearly" : e.repeat;
}

export function newEntry(type: EntryType, order: number): Entry {
  return {
    id: nt.id(),
    type,
    icon: defaultIcon(type),
    color: defaultColor(type),
    shape: "circle",
    name: "",
    note: "",
    date: dateStr(todayStart()),
    // 生日与纪念日新建默认每年重复（纪念日按周年），倒数日默认不重复
    repeat: type === "birthday" || type === "anniversary" ? "yearly" : "none",
    timing: "up",
    startDayOne: false,
    pinned: false,
    archived: false,
    badge: "porcelain",
    lunar: null,
    remind: [0],
    order,
    createdAt: Date.now(),
  };
}

export function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function dateStr(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 校验 YYYY-MM-DD 且是真实存在的本地日期（拒绝 2024-02-31 这类会被自动进位的值）。 */
export function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  if (y < 1900 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
}

export function isYearlessBirthday(e: Pick<Entry, "type" | "date">): boolean {
  return e.type === "birthday" && /^\d{2}-\d{2}$/.test(e.date);
}

/** 无年份时保留闰日、闰月和三十，按实际发生年份决定是否回退。 */
export function isValidEntryDate(e: Pick<Entry, "type" | "date" | "lunar">): boolean {
  if (!isYearlessBirthday(e)) return isValidDate(e.date);
  const [month, day] = e.date.split("-").map(Number);
  if (month < 1 || month > 12 || day < 1) return false;
  if (e.lunar == null) return day <= lastDayOfMonth(2000, month - 1);
  return day <= 30 && e.lunar.month === month && e.lunar.day === day && typeof e.lunar.leap === "boolean";
}

/** 本地"今天"零点。日期一律用本地年月日，绝不 toISOString()。 */
export function todayStart(): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
}

/** 解析 YYYY-MM-DD 为本地零点日期。 */
export function parseDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** 日历天差 b - a（按本地年月日，忽略时分与夏令时）。 */
export function diffDays(a: Date, b: Date): number {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / 86400000);
}

function lastDayOfMonth(y: number, m: number): number {
  return new Date(y, m + 1, 0).getDate();
}

function clampMD(y: number, m: number, day: number): Date {
  return new Date(y, m, Math.min(day, lastDayOfMonth(y, m)));
}

/** 某年里的"同月同日"，2/29 在非闰年落到 2/28（与 occurrenceOnOrAfter 一致）。 */
function sameMonthDay(year: number, month: number, day: number): Date {
  return clampMD(year, month, day);
}

export function addDays(day: Date, n: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + n);
}

/** 条目是否按农历重复（仅每年重复的生日与纪念日，且存了农历月日）。 */
export function isLunarEntry(e: Entry): boolean {
  if (!e.lunar) return false;
  if (e.type === "birthday") return true;
  return e.type === "anniversary" && e.repeat === "yearly";
}

/** 条目农历月日对应的公历日期（农历年 year）：该年没有所选的闰月时按平月，小月没有三十时取廿九。 */
function lunarOccurrence(e: Entry, lunarYear: number): Date | null {
  const l = e.lunar;
  if (!l || lunarYear < LUNAR_MIN_YEAR || lunarYear > LUNAR_MAX_YEAR) return null;
  const leap = l.leap && lunarLeapMonth(lunarYear) === l.month;
  const maxDay = leap ? lunarDaysOf(lunarYear, l.month, true) : lunarDaysOf(lunarYear, l.month, false);
  if (!maxDay) return null;
  return lunarToSolar(lunarYear, l.month, Math.min(l.day, maxDay), leap);
}

/** 从 from 起 >= from 的下一次发生日；农历条目按农历月日换算到公历（不早于起始日）。 */
export function nextOccurrenceFrom(e: Entry, from: Date): Date {
  const base = isYearlessBirthday(e) ? null : parseDate(e.date);
  const repeat = effectiveRepeat(e);
  if (isLunarEntry(e) && repeat === "yearly") {
    if (base && base > from) return base;
    const fromL = solarToLunar(from);
    if (fromL) {
      for (let y = fromL.year; y <= fromL.year + 1; y++) {
        const occ = lunarOccurrence(e, y);
        if (occ && diffDays(from, occ) >= 0) return occ;
      }
    }
  }
  // 超出农历数据范围时沿用公历同月日兜底。只记月日的生日没有起始年下限。
  if (base) return occurrenceOnOrAfter(base, repeat, from);
  const [month, day] = e.date.split("-").map(Number);
  return yearlyOnOrAfter(month - 1, day, from);
}

/** 农历条目到 today 已满的整年数（周岁 / 周年）；起始日未到返回 null。 */
function lunarFullYears(e: Entry, today: Date): number | null {
  const base = parseDate(e.date);
  if (base.getTime() > today.getTime()) return null;
  const baseL = solarToLunar(base);
  const todayL = solarToLunar(today);
  if (!baseL || !todayL) return fullYears(base, today);
  let years = todayL.year - baseL.year;
  const occ = lunarOccurrence(e, todayL.year);
  if (occ && occ.getTime() > today.getTime()) years -= 1;
  return Math.max(0, years);
}

/** 返回 >= from（零点）的下一次发生日；none 直接返回原始日期。 */
export function occurrenceOnOrAfter(base: Date, repeat: Repeat, from: Date): Date {
  const f = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  if (repeat === "none") return base;
  if (repeat === "daily") return f.getTime() < base.getTime() ? new Date(base) : f;
  if (repeat === "weekly") {
    const diff = diffDays(base, f);
    return diff <= 0 ? new Date(base) : addDays(base, Math.ceil(diff / 7) * 7);
  }
  if (repeat === "monthly") {
    let y = f.getFullYear();
    let m = f.getMonth();
    let t = clampMD(y, m, base.getDate());
    if (t.getTime() < f.getTime()) {
      m += 1;
      if (m > 11) { m = 0; y += 1; }
      t = clampMD(y, m, base.getDate());
    }
    return t.getTime() < base.getTime() ? new Date(base) : t;
  }
  const t = yearlyOnOrAfter(base.getMonth(), base.getDate(), f);
  return t.getTime() < base.getTime() ? new Date(base) : t;
}

function yearlyOnOrAfter(monthIndex: number, day: number, from: Date): Date {
  const year = from.getFullYear();
  const date = sameMonthDay(year, monthIndex, day);
  return diffDays(from, date) < 0 ? sameMonthDay(year + 1, monthIndex, day) : date;
}

/** 从 base 到 today 已满的整年数（同月同日按 2/29 -> 2/28 规则）。 */
function fullYears(base: Date, today: Date): number {
  let years = today.getFullYear() - base.getFullYear();
  if (diffDays(sameMonthDay(today.getFullYear(), base.getMonth(), base.getDate()), today) < 0) years -= 1;
  return Math.max(0, years);
}

export interface Display {
  number: string;
  captionKey: "accumulated" | "remaining" | "toBirthday" | "elapsed" | "today" | "notYet" | "years" | "toYears";
  captionArg?: number;
  target: Date;
  sortValue: number;
}

/** 计算列表项的展示数据。sortValue：今天=0，即将到来按剩余天数升序，已过/累计排在最后。 */
export function displayOf(e: Entry, today: Date): Display {
  const repeat = effectiveRepeat(e);

  if (e.type === "anniversary") {
    const base = parseDate(e.date);
    const accumulated = diffDays(base, today);
    if (accumulated < 0) {
      const remaining = -accumulated;
      return { number: String(remaining), captionKey: "notYet", target: base, sortValue: remaining };
    }
    const lunarYears = isLunarEntry(e) ? lunarFullYears(e, today) : null;
    const years = repeat === "yearly" ? (lunarYears ?? fullYears(base, today)) : 0;
    // 起始日算第 1 天只影响正计时的显示天数；今天/已过的分组与排序仍按原始日期差，避免起始日当天被归入已过
    const inclusive = e.startDayOne === true && e.timing === "up";
    const captionKey: Display["captionKey"] = years > 0 ? "years" : accumulated === 0 && !inclusive ? "today" : "accumulated";
    if (accumulated === 0) {
      if (inclusive) {
        return {
          number: "1",
          captionKey,
          captionArg: years > 0 ? years : undefined,
          target: base,
          sortValue: 0,
        };
      }
      return {
        number: "",
        captionKey,
        captionArg: years > 0 ? years : undefined,
        target: base,
        sortValue: 0,
      };
    }
    return {
      number: String(accumulated + (inclusive ? 1 : 0)),
      captionKey,
      captionArg: years > 0 ? years : undefined,
      target: base,
      sortValue: PAST_BASE + accumulated,
    };
  }

  // countdown / birthday：都显示到目标日的剩余天数
  const target = nextOccurrenceFrom(e, today);
  const remaining = diffDays(today, target);
  if (repeat === "none" && remaining < 0) {
    const elapsed = -remaining;
    return { number: String(elapsed), captionKey: "elapsed", target, sortValue: PAST_BASE + elapsed };
  }
  if (remaining === 0) {
    return { number: "", captionKey: "today", target, sortValue: 0 };
  }
  return { number: String(remaining), captionKey: e.type === "birthday" ? "toBirthday" : "remaining", target, sortValue: remaining };
}

/**
 * 主页卡片右侧的展示数据：仅纪念日的倒计时模式与 displayOf 不同
 * （显示距离下一次周年还有多少天），其余情况与 displayOf 完全一致。
 * 排序值、详情页与表单摘要仍使用 displayOf，不受展示方式影响。
 */
export function cardDisplayOf(e: Entry, today: Date): Display {
  const base = displayOf(e, today);
  // 倒计时（距下一次周年）只对每年重复的纪念日生效；不重复的纪念日按累计天数展示
  if (e.type !== "anniversary" || e.timing !== "down" || effectiveRepeat(e) !== "yearly") return base;
  const next = nextAnniversaryOf(e, today);
  // 起始日还没到（尚无周年）或数据异常时，沿用「未到」的剩余天数
  if (!next || next.years === 0) return base;
  if (next.days === 0) {
    return { ...base, number: "", captionKey: "years", captionArg: next.years };
  }
  return { ...base, number: String(next.days), captionKey: "toYears", captionArg: next.years };
}

export interface NextAnniversary {
  /** 距第几周年；起始日尚未到时为 0（下一次就是起始日）。 */
  years: number;
  date: Date;
  /** 距今天的天数；恰逢周年当天为 0。 */
  days: number;
}

/**
 * 纪念日的下一次周年：严格晚于今天的下一次同月同日（2/29 在非闰年落 2/28）。
 * 起始日还没到时，下一次纪念日就是起始日本身（years = 0）。
 */
export function nextAnniversaryOf(e: Entry, today: Date): NextAnniversary | null {
  if (e.type !== "anniversary") return null;
  const base = parseDate(e.date);
  if (base.getTime() > today.getTime()) {
    return { years: 0, date: base, days: diffDays(today, base) };
  }
  if (isLunarEntry(e)) {
    const baseL = solarToLunar(base);
    const todayL = solarToLunar(today);
    if (baseL && todayL) {
      let y = todayL.year;
      let occ = lunarOccurrence(e, y);
      if (occ && occ.getTime() === today.getTime() && y - baseL.year >= 1) {
        return { years: y - baseL.year, date: today, days: 0 };
      }
      if (!occ || occ.getTime() <= today.getTime()) {
        y += 1;
        occ = lunarOccurrence(e, y);
      }
      if (occ) return { years: y - baseL.year, date: occ, days: diffDays(today, occ) };
    }
  }
  // 今天恰好是某一周年（不含起始日当天）：当天即第 N 周年
  const todayOrdinal = today.getFullYear() - base.getFullYear();
  const thisYear = sameMonthDay(today.getFullYear(), base.getMonth(), base.getDate());
  if (todayOrdinal >= 1 && diffDays(thisYear, today) === 0) {
    return { years: todayOrdinal, date: today, days: 0 };
  }
  let y = today.getFullYear();
  let next = thisYear;
  if (next.getTime() <= today.getTime()) {
    y += 1;
    next = sameMonthDay(y, base.getMonth(), base.getDate());
  }
  return { years: next.getFullYear() - base.getFullYear(), date: next, days: diffDays(today, next) };
}

/** 周岁年龄（生日用）。2/29 生日在非闰年按 2/28 计。 */
export function ageOf(e: Entry, today: Date): number | null {
  if (e.type !== "birthday" || isYearlessBirthday(e)) return null;
  const base = parseDate(e.date);
  if (base.getTime() > today.getTime()) return null;
  const age = isLunarEntry(e) ? lunarFullYears(e, today) : fullYears(base, today);
  return age !== null && age >= 0 ? age : null;
}

/** 纪念日已满的周年数（每年重复或非重复均按经过的整年计）。非纪念日、起始日未到或未满一年为 null。 */
export function anniversaryYearsOf(e: Entry, today: Date): number | null {
  if (e.type !== "anniversary") return null;
  const base = parseDate(e.date);
  if (base.getTime() > today.getTime()) return null;
  const years = isLunarEntry(e) ? lunarFullYears(e, today) : fullYears(base, today);
  return years !== null && years >= 1 ? years : null;
}

/** 列表排序方式：自定义（拖动保存的顺序）、时间正序（今天 → 即将到来由近到远 → 已过由近到远）、时间倒序（正序的反向）。 */
export type SortMode = "custom" | "timeAsc" | "timeDesc";
export const SORT_MODES: SortMode[] = ["custom", "timeAsc", "timeDesc"];

/** 自定义顺序的排位：列表里没有记录的新条目排在已有条目之后，再按创建序号兜底。 */
function customCompare(a: Entry, b: Entry, rank: Map<string, number>): number {
  const ra = rank.get(a.id);
  const rb = rank.get(b.id);
  if (ra !== undefined && rb !== undefined) {
    if (ra !== rb) return ra - rb;
  } else if (ra !== undefined) return -1;
  else if (rb !== undefined) return 1;
  return a.order - b.order || a.createdAt - b.createdAt;
}

/** 未归档条目的排序数据：置顶优先，其次按排序方式；倒计时模式的纪念日按距下一次周年的天数排。 */
function orderedRows(
  entries: Entry[],
  today: Date,
  mode: SortMode = "timeAsc",
  customOrder: string[] = [],
): { entry: Entry; display: Display; sort: number; upcoming: boolean }[] {
  const rank = mode === "custom" ? new Map(customOrder.map((id, i) => [id, i])) : null;
  return entries
    .filter((e) => !e.archived)
    .map((e) => {
      const display = cardDisplayOf(e, today);
      let sort = display.sortValue;
      // 倒计时模式的纪念日：displayOf 的排序值是累计天数，这里改用距下一次周年的天数
      if (e.type === "anniversary" && e.timing === "down" && effectiveRepeat(e) === "yearly") {
        const next = nextAnniversaryOf(e, today);
        if (next && next.years > 0) sort = next.days;
      }
      return { entry: e, display, sort, upcoming: sort < PAST_BASE };
    })
    .sort((a, b) => {
      // 置顶与非置顶永远分组：置顶组始终在前，任何排序方式都不能把两组混排
      if (a.entry.pinned !== b.entry.pinned) return a.entry.pinned ? -1 : 1;
      if (rank) return customCompare(a.entry, b.entry, rank);
      if (a.sort !== b.sort) return mode === "timeDesc" ? b.sort - a.sort : a.sort - b.sort;
      return a.entry.order - b.entry.order || a.entry.createdAt - b.entry.createdAt;
    });
}

/** 未归档条目按主页当前排序方式排好（置顶优先），附带展示数据。 */
export function sortedActiveEntries(
  entries: Entry[],
  today: Date,
  mode: SortMode = "timeAsc",
  customOrder: string[] = [],
): { entry: Entry; display: Display }[] {
  return orderedRows(entries, today, mode, customOrder).map(({ entry, display }) => ({ entry, display }));
}

/** “接下来”面板用的即将到来条目：只取今天及以后（不含已过 / 累计），跟随主页排序，可限制条数。 */
export function upcomingEntries(
  entries: Entry[],
  today: Date,
  limit?: number,
  mode: SortMode = "timeAsc",
  customOrder: string[] = [],
): { entry: Entry; display: Display }[] {
  const list = orderedRows(entries, today, mode, customOrder)
    .filter((x) => x.upcoming)
    .map(({ entry, display }) => ({ entry, display }));
  return limit === undefined ? list : list.slice(0, limit);
}

/**
 * 把已保存的自定义顺序规整为当前所有条目的完整顺序：保留有效顺序、丢掉已删除的 id，
 * 新条目按创建序号排在末尾。删除后撤销恢复的条目只要 id 还在原来的数组里，就能回到原位。
 */
export function effectiveCustomOrder(entries: Entry[], saved: string[]): string[] {
  const known = new Set(entries.map((e) => e.id));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of saved) {
    if (known.has(id) && !seen.has(id)) {
      out.push(id);
      seen.add(id);
    }
  }
  entries
    .filter((e) => !seen.has(e.id))
    .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
    .forEach((e) => out.push(e.id));
  return out;
}

/**
 * 把界面里看到的新顺序合回完整的自定义顺序：只替换可见条目原来占据的槽位，
 * 被当前分类筛选隐藏的条目保持原位，避免在某个分类里拖动后打乱其他分类的相对顺序。
 */
export function mergeCustomOrder(base: string[], visibleOrder: string[]): string[] {
  const visible = new Set(visibleOrder);
  const next = base.slice();
  let i = 0;
  for (let j = 0; j < next.length && i < visibleOrder.length; j++) {
    if (visible.has(next[j])) next[j] = visibleOrder[i++];
  }
  while (i < visibleOrder.length) next.push(visibleOrder[i++]);
  return next;
}

/** 下一次生日当天将满的周岁；今天就是生日时等于当前周岁。非生日或出生日期在未来为 null。 */
export function nextAgeOf(e: Entry, today: Date): number | null {
  const age = ageOf(e, today);
  if (age === null) return null;
  const next = nextOccurrenceFrom(e, today);
  return diffDays(today, next) > 0 ? age + 1 : age;
}
