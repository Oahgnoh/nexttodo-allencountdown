/** 日期提醒：把条目排成近 30 天内的设备通知，并与宿主已排程的通知做差量同步。 */

import {
  type Entry,
  REMIND_OFFSETS,
  addDays,
  dateStr,
  effectiveRepeat,
  loadEntries,
  nextOccurrenceFrom,
  normalizeRemind,
  parseDate,
  type RemindOffset,
} from "./model";
import { loadPrefs, savedRemindEnabled, savedRemindTime } from "./prefs";
import { shortDateLabel, t } from "./i18n";

export const REMIND_NOTICE_PREFIX = "remind:";
/** 宿主每个插件在一台设备上最多同时排 20 条。 */
export const REMIND_MAX = 20;
/** 宿主只接受 30 天以内的通知。 */
export const REMIND_HORIZON_MS = 30 * 24 * 3600 * 1000;
/** 留 1 分钟余量，避免同步时恰好越过 30 天边界。 */
const HORIZON_SAFE_MS = REMIND_HORIZON_MS - 60_000;
/** 通知点击标记：后台收到 `notification` 事件后写入本设备存储，主页读取后直达对应条目。 */
export const TAP_KEY = "remind/tap";
export const REMIND_ACTION_OPEN = "open";

export interface PlannedNotice {
  id: string;
  entryId: string;
  occurrence: string;
  offset: RemindOffset;
  at: number;
  title: string;
  body: string;
  actions?: { action: string; title: string }[];
}

export interface NoticeLike {
  id: string;
  at: number;
  title: string;
  body?: string;
  actions?: { action: string; title: string }[];
}

export interface PlanOptions {
  now: number;
  time: string;
  /** 是否带通知按钮；手机 App 上可以带，桌面卡片上的按钮不会打开窗口，因此不带。 */
  actions?: boolean;
}

function midnightOf(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function atTime(day: Date, h: number, m: number): number {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, 0, 0).getTime();
}

function timeParts(time: string): { h: number; m: number } {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) return { h: 9, m: 0 };
  return { h: Number(match[1]), m: Number(match[2]) };
}

function noticeId(entryId: string, occurrence: string, offset: number): string {
  const compact = occurrence.replaceAll("-", "");
  const suffix = `:${compact}:${offset}`;
  const maxEntry = Math.max(1, 64 - REMIND_NOTICE_PREFIX.length - suffix.length);
  return `${REMIND_NOTICE_PREFIX}${entryId.slice(0, maxEntry)}${suffix}`;
}

export function isReminderNotice(id: string): boolean {
  return id.startsWith(REMIND_NOTICE_PREFIX);
}

/** 从通知 id 还原条目 id；点击通知后用来直达对应日子。 */
export function entryIdFromNoticeId(id: string): string | null {
  if (!isReminderNotice(id)) return null;
  const rest = id.slice(REMIND_NOTICE_PREFIX.length);
  const offsetSep = rest.lastIndexOf(":");
  if (offsetSep <= 0) return null;
  const beforeOffset = rest.slice(0, offsetSep);
  const dateSep = beforeOffset.lastIndexOf(":");
  if (dateSep <= 0) return null;
  return beforeOffset.slice(0, dateSep);
}

function typeLabel(entry: Entry): string {
  const cap = entry.type.charAt(0).toUpperCase() + entry.type.slice(1);
  return t(`type${cap}`);
}

function titleOf(entry: Entry, offset: number): string {
  if (offset === 0) return t("remindNotifToday", { name: entry.name });
  if (offset === 1) return t("remindNotifBeforeOne", { name: entry.name });
  return t("remindNotifBefore", { name: entry.name, n: offset });
}

interface Candidate {
  notice: PlannedNotice;
  order: number;
  createdAt: number;
}

/**
 * 纯排程：按当前时间与配置算出近 30 天内最靠前的 20 条通知。
 * - 每个条目按所选档位（0 当天、1/3/7 天前）各取「下一次尚未过点」的发生日；
 * - 不重复条目只看原始日期，已过点或超出 30 天的不排；
 * - 农历条目复用 nextOccurrenceFrom 的农历换算；
 * - 置顶 / 排序不影响提醒，只按提醒时间先后取前 20 条。
 */
export function planReminders(entries: Entry[], opts: PlanOptions): PlannedNotice[] {
  const { now } = opts;
  const { h, m } = timeParts(opts.time);
  const today = midnightOf(new Date(now));
  const todayTime = atTime(today, h, m);
  const limit = now + HORIZON_SAFE_MS;
  const candidates: Candidate[] = [];

  for (const entry of entries) {
    if (entry.archived || !entry.name.trim()) continue;
    const offsets = normalizeRemind(entry.remind);
    if (!offsets.length) continue;
    const repeat = effectiveRepeat(entry);
    for (const offset of offsets) {
      let occurrence: Date | null = null;
      let at: number;
      if (repeat === "none") {
        const base = parseDate(entry.date);
        const reminderDay = addDays(base, -offset);
        at = atTime(reminderDay, h, m);
        if (at <= now || at > limit) continue;
        occurrence = base;
      } else {
        // 提前 d 天的提醒发生在发生日之前 d 天：要今天就能提醒，下一个发生日最早是今天 + d；
        // 如果今天这个时间已经过了，则提醒日从明天开始算，对应发生日再往后一天。
        let firstOccurrence = addDays(today, offset);
        if (todayTime <= now) firstOccurrence = addDays(firstOccurrence, 1);
        occurrence = nextOccurrenceFrom(entry, firstOccurrence);
        const reminderDay = addDays(occurrence, -offset);
        at = atTime(reminderDay, h, m);
        if (at <= now || at > limit) continue;
      }
      const occurrenceStr = dateStr(occurrence);
      const notice: PlannedNotice = {
        id: noticeId(entry.id, occurrenceStr, offset),
        entryId: entry.id,
        occurrence: occurrenceStr,
        offset,
        at,
        title: titleOf(entry, offset),
        body: t("remindNotifBody", { date: shortDateLabel(occurrence), type: typeLabel(entry) }),
        ...(opts.actions ? { actions: [{ action: REMIND_ACTION_OPEN, title: t("remindActionOpen") }] } : {}),
      };
      candidates.push({ notice, order: entry.order, createdAt: entry.createdAt });
    }
  }

  candidates.sort(
    (a, b) =>
      a.notice.at - b.notice.at ||
      a.order - b.order ||
      a.createdAt - b.createdAt ||
      a.notice.offset - b.notice.offset ||
      a.notice.id.localeCompare(b.notice.id),
  );
  return candidates.slice(0, REMIND_MAX).map((c) => c.notice);
}

function sameActions(a?: { action: string; title: string }[], b?: { action: string; title: string }[]): boolean {
  return JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
}

function sameNotice(existing: NoticeLike, desired: PlannedNotice): boolean {
  return (
    existing.at === desired.at &&
    existing.title === desired.title &&
    (existing.body ?? "") === desired.body &&
    sameActions(existing.actions, desired.actions)
  );
}

/** 差量计算：返回需要取消的 id 与需要新排 / 更新的通知；只比较本插件的 `remind:` 通知。 */
export function diffNotices(
  existing: NoticeLike[],
  desired: PlannedNotice[],
): { cancel: string[]; schedule: PlannedNotice[] } {
  const wanted = new Map(desired.map((d) => [d.id, d]));
  const seen = new Set<string>();
  const cancel: string[] = [];
  const schedule: PlannedNotice[] = [];
  for (const n of existing) {
    if (!isReminderNotice(n.id) || seen.has(n.id)) continue;
    seen.add(n.id);
    const want = wanted.get(n.id);
    if (!want) cancel.push(n.id);
    else if (!sameNotice(n, want)) {
      cancel.push(n.id);
      schedule.push(want);
    }
  }
  for (const d of desired) {
    if (!seen.has(d.id)) schedule.push(d);
  }
  return { cancel, schedule };
}

async function notifyList(): Promise<NoticeLike[]> {
  try {
    return (await nt.notify.list()) as NoticeLike[];
  } catch (err) {
    console.warn("[countdown] 读取已排程通知失败", err);
    return [];
  }
}

async function cancelOne(id: string): Promise<void> {
  try {
    await nt.notify.cancel(id);
  } catch (err) {
    if ((err as { code?: string })?.code === "too_fast") throw err;
    console.warn("[countdown] 取消通知失败", id, err);
  }
}

async function scheduleOne(n: PlannedNotice): Promise<void> {
  try {
    const payload: {
      id: string;
      at: number;
      title: string;
      body: string;
      actions?: { action: string; title: string }[];
    } = { id: n.id, at: n.at, title: n.title, body: n.body };
    if (n.actions?.length) payload.actions = n.actions;
    await nt.notify.schedule(payload);
  } catch (err) {
    if ((err as { code?: string })?.code === "too_fast") throw err;
    console.warn("[countdown] 排程通知失败", n.id, err);
  }
}

// 通知、卡片和条目共享写入额度。批量导入只使用剩余额度，后台下一轮按实际差量补齐。
let remainingWrites = Infinity;
let pending = false;
export function remindersPending(): boolean { return pending; }

async function syncOnce(): Promise<void> {
  await loadPrefs();
  const entries = savedRemindEnabled() ? await loadEntries() : [];
  const withActions = Boolean(nt.context.can?.notifyActions && !nt.context.can?.notifyWindow);
  const desired = planReminders(entries, { now: Date.now(), time: savedRemindTime(), actions: withActions });
  const existing = await notifyList();
  const { cancel, schedule } = diffNotices(existing, desired);
  pending = cancel.length + schedule.length > remainingWrites;
  // 额度不足时给近期通知留出排程次数，避免只取消不补排。先腾空位，不能超过 20 条。
  const slots = Math.max(0, REMIND_MAX - existing.length);
  const take = Math.min(schedule.length, remainingWrites, Math.floor((remainingWrites + slots) / 2));
  const remove = Math.min(cancel.length, remainingWrites - take);
  remainingWrites -= remove + take;
  for (const id of cancel.slice(0, remove)) await cancelOne(id);
  for (const n of schedule.slice(0, take)) await scheduleOne(n);
}

let busy = false;
let rerun = false;
let waiters: Array<() => void> = [];

/**
 * 同步本插件的设备通知：读取最新偏好与条目，计算 30 天内的排程并与宿主列表做差量更新。
 * 同一页面内并发调用会合并成「当前一轮 + 最多一轮补刷」，不重复写通知。
 */
export function syncReminders(maxWrites = Infinity): Promise<void> {
  if (!nt.context?.can?.notify) return Promise.resolve();
  remainingWrites = busy ? Math.min(remainingWrites, maxWrites) : maxWrites;
  return new Promise<void>((resolve) => {
    waiters.push(resolve);
    if (busy) {
      rerun = true;
      return;
    }
    busy = true;
    void (async () => {
      try {
        do {
          rerun = false;
          await syncOnce();
        } while (rerun);
      } catch (err) {
        pending = true;
        console.warn("[countdown] 同步日期提醒失败", err);
      } finally {
        busy = false;
        const list = waiters;
        waiters = [];
        for (const done of list) done();
      }
    })();
  });
}

export interface ReminderStatus {
  supported: boolean;
  enabled: boolean;
  items: NoticeLike[];
}

/** 设置页用：本设备是否支持通知、开关状态与当前已排程的本插件通知（按时间升序）。 */
export async function reminderStatus(): Promise<ReminderStatus> {
  const supported = Boolean(nt.context?.can?.notify);
  const enabled = savedRemindEnabled();
  if (!supported || !enabled) return { supported, enabled, items: [] };
  const list = await notifyList();
  const items = list.filter((n) => isReminderNotice(n.id)).sort((a, b) => a.at - b.at);
  return { supported, enabled, items };
}

/** 读取并清掉通知点击标记；过期的标记忽略，避免很久以后打开插件时突然跳转。 */
export async function takeReminderTap(maxAgeMs = 120_000): Promise<string | null> {
  try {
    const raw = await nt.device.storage.get(TAP_KEY);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const rec = raw as { entryId?: unknown; at?: unknown };
    const entryId = typeof rec.entryId === "string" ? rec.entryId : null;
    const at = typeof rec.at === "number" ? rec.at : 0;
    try {
      await nt.device.storage.remove(TAP_KEY);
    } catch {}
    if (!entryId) return null;
    const now = Date.now();
    if (at > now + 60_000 || now - at > maxAgeMs) return null;
    return entryId;
  } catch {
    return null;
  }
}

/** 测试与排程比较用：给定档位是否合法。 */
export function isRemindOffset(v: unknown): v is RemindOffset {
  return typeof v === "number" && (REMIND_OFFSETS as readonly number[]).includes(v);
}
