/**
 * 通知排程：设置页总开关 + 全局提醒时刻 + 每条目提醒时机。
 * 只排未来 30 天内、设置页所选本地时刻（默认 09:00）的提醒；后台页定期重算，把新进入窗口的日子补排进去。
 * 不依赖 nt.notify.list()（接口 1.2 起），自己用 nt.storage 记录已排的 id 与触发时间。
 */

import { type Entry, type Reminder, dateStr, loadEntries, nextOccurrenceOf, todayStart } from "./model";
import { t } from "./i18n";

const SWITCH_KEY = "pref/notify";
const TIME_KEY = "pref/notify-time";
const DEFAULT_TIME = "09:00";
const PLANNED_KEY = "remind/planned";
/** 每台设备最多 20 条待发通知，优先排最近的。 */
const MAX_NOTICES = 20;
/** 宿主规定最晚 30 天；这里留一点余量，避免边界处被拒。 */
const WINDOW_MS = 29 * 24 * 60 * 60 * 1000;
/** 提前量不足 1 分钟的当作已过，避免「立即弹出」。 */
const MIN_LEAD_MS = 60 * 1000;

/** 把 "HH:MM" 拆成时、分；非法值回退到默认 09:00。 */
function parseTime(raw: unknown): [number, number] {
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

/** 读取全局提醒时刻，返回规范化的 "HH:MM"。老用户或未设置过一律 09:00。 */
export async function notifyTime(): Promise<string> {
  try {
    const raw = await nt.storage.get(TIME_KEY);
    const [h, min] = parseTime(raw);
    return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  } catch {
    return DEFAULT_TIME;
  }
}

/** 保存全局提醒时刻，规范化后写入（输入框被清空时回退默认）。 */
export async function saveNotifyTime(value: string): Promise<void> {
  const [h, min] = parseTime(value);
  const normalized = `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  await nt.storage.set(TIME_KEY, normalized);
}

interface Plan {
  id: string;
  at: number;
  title: string;
  body: string;
}

interface Tracked {
  id: string;
  at: number;
}

/** 当前设备能否发通知：网页版为 false。老宿主没有 can 字段时按可发处理。 */
export function canNotify(): boolean {
  return nt.context.can?.notify !== false;
}

export async function notifyEnabled(): Promise<boolean> {
  try {
    return (await nt.storage.get(SWITCH_KEY)) === true;
  } catch {
    return false;
  }
}

export async function saveNotifyEnabled(on: boolean): Promise<void> {
  await nt.storage.set(SWITCH_KEY, on);
}

function daysBefore(r: Reminder): number {
  if (r === "before1") return 1;
  if (r === "before7") return 7;
  return 0;
}

/** 在提醒日的本地所选时刻触发，不用 UTC。 */
function reminderAt(day: Date, r: Reminder, hour: number, minute: number): number {
  const offset = daysBefore(r);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() - offset, hour, minute, 0, 0).getTime();
}

function bodyOf(e: Entry, r: Reminder): string {
  const key = r === "before1" ? "notifyBodyBefore1" : r === "before7" ? "notifyBodyBefore7" : "notifyBodyDay";
  return t(key, { name: e.name });
}

/** 条目 → 一条待排通知；已过、太远或不会重复的日子返回 null。 */
function planFor(e: Entry, hour: number, minute: number): Plan | null {
  if (e.remind === "off" || e.archived) return null;
  const today = todayStart();
  const now = Date.now();
  let day = nextOccurrenceOf(e, today);
  if (!day) return null;
  let at = reminderAt(day, e.remind, hour, minute);

  // 当天的提醒时刻已经过去时，会重复的条目顺延到下一次发生日，避免刚排好就弹
  const repeats = e.type === "birthday" || e.repeat !== "none";
  if (at <= now + MIN_LEAD_MS && repeats) {
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    day = nextOccurrenceOf(e, tomorrow);
    if (day) at = reminderAt(day, e.remind, hour, minute);
  }
  if (at <= now + MIN_LEAD_MS || at > now + WINDOW_MS || !day) return null;

  return {
    id: `rem/${e.id}/${dateStr(day)}`.slice(0, 64),
    at,
    title: (e.name || t("remind")).slice(0, 100),
    body: bodyOf(e, e.remind).slice(0, 500),
  };
}

async function loadTracked(): Promise<Tracked[]> {
  try {
    const raw = await nt.storage.get(PLANNED_KEY);
    if (!Array.isArray(raw)) return [];
    const list = raw as unknown[];
    return list
      .filter((x): x is { id: string; at: number } => !!x && typeof x === "object" && typeof (x as { id?: unknown }).id === "string" && typeof (x as { at?: unknown }).at === "number")
      .map((x) => ({ id: x.id, at: x.at }));
  } catch {
    return [];
  }
}

/** 计算并重排通知：取消已失效/时间变动的，排上新增的；整个过程串行，避免并发重复写。 */
let running = false;
export async function syncNotifications(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const [enabled, timeRaw, entries, tracked] = await Promise.all([
      notifyEnabled(),
      nt.storage.get(TIME_KEY).catch(() => null),
      loadEntries(),
      loadTracked(),
    ]);
    const [hour, minute] = parseTime(timeRaw);
    const plans: Plan[] = enabled && canNotify()
      ? entries
          .map((e) => planFor(e, hour, minute))
          .filter((p): p is Plan => p !== null)
          .sort((a, b) => a.at - b.at)
          .slice(0, MAX_NOTICES)
      : [];
    const wanted = new Map(plans.map((p) => [p.id, p]));
    const trackedAt = new Map(tracked.map((x) => [x.id, x.at]));

    for (const [id, at] of trackedAt) {
      if (wanted.get(id)?.at !== at) {
        try {
          await nt.notify.cancel(id);
        } catch {
          // 已经弹过或被宿主收回：忽略
        }
      }
    }

    const kept: Tracked[] = [];
    for (const p of plans) {
      if (trackedAt.get(p.id) === p.at) {
        kept.push({ id: p.id, at: p.at });
        continue;
      }
      try {
        await nt.notify.schedule(p);
        kept.push({ id: p.id, at: p.at });
      } catch (err) {
        console.warn("[countdown] 排程通知失败", err);
      }
    }
    await nt.storage.set(PLANNED_KEY, kept as unknown as Parameters<typeof nt.storage.set>[1]);
  } catch (err) {
    console.warn("[countdown] 同步通知失败", err);
  } finally {
    running = false;
  }
}

/** 合并短时间内的多次触发（数据事件、设置页改动、回到前台）。 */
let timer = 0;
export function scheduleNotifySync(delay = 500): void {
  if (timer) return;
  timer = window.setTimeout(() => {
    timer = 0;
    void syncNotifications();
  }, delay);
}
