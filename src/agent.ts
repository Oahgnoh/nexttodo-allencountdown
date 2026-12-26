/** NextTodo 先按清单校验参数、检查令牌权限并串行分发动作。这里只操作本插件的日子。 */
import { syncCards } from "./cards";
import { lang } from "./i18n";
import { lunarToSolar, solarToLunar } from "./lunar";
import {
  type Entry, type EntryType, REMIND_OFFSETS, addDays, ageOf, anniversaryYearsOf, dateStr, diffDays,
  isValidDate, isValidEntryDate, isYearlessBirthday, loadEntries, loadEntry, newEntry, nextAgeOf, nextOccurrenceFrom, normalizeRemind, pad,
  parseDate, removeEntry, saveEditedEntry, saveEntry, todayStart,
} from "./model";
import { loadPrefs, savedRemindEnabled, savedRemindTime, savedShape } from "./prefs";
import { remindersPending, syncReminders } from "./reminders";

const BATCH_LIMIT = 50;
const WRITES_PER_MINUTE = 60;

type Fields = Partial<Pick<Entry, "name" | "note" | "date" | "repeat" | "timing" | "startDayOne" | "remind">> & {
  calendar?: "solar" | "lunar" | "lunar_leap";
};
type NewDay = Fields & Pick<Entry, "name" | "type" | "date">;
type Search = {
  query?: string;
  type?: EntryType;
  scope?: "active" | "archived" | "all";
  withinDays?: number;
  offset?: number;
  limit?: number;
};

function fail(zh: string, en: string): never {
  throw new Error(lang() === "zh" ? zh : en);
}

async function requireEntry(id: string) {
  const entry = await loadEntry(id);
  if (!entry) fail("日子不存在，请用 list_entries 重新查询。", "Entry not found. Check list_entries for the current ID.");
  return entry;
}

function reminderSettings() {
  return { enabled: savedRemindEnabled(), time: savedRemindTime(), deviceSupportsNotifications: !!nt.context.can?.notify };
}

function calendarOf(e: Entry) {
  return e.lunar ? (e.lunar.leap ? "lunar_leap" : "lunar") : "solar";
}

/** 无出生年时不存在唯一公历起始日；用历法和月日共同去重、确认删除。 */
function dateKey(e: Entry): string {
  return isYearlessBirthday(e) ? `${calendarOf(e)}:${e.date}` : e.date;
}

/** 输入和返回的 date 都使用 calendar 指定的历法；nextDate 始终是实际发生的公历日。 */
function describe(e: Entry, today: Date) {
  const base = isYearlessBirthday(e) ? null : parseDate(e.date);
  const lunar = base && e.lunar && solarToLunar(base);
  const next = nextOccurrenceFrom(e, today);
  const remaining = diffDays(today, next);
  const elapsed = base ? diffDays(base, today) : null;
  return {
    id: e.id, name: e.name, type: e.type, archived: e.archived, pinned: e.pinned,
    date: lunar && e.lunar ? `${lunar.year}-${pad(e.lunar.month)}-${pad(e.lunar.day)}` : e.date,
    calendar: calendarOf(e), solarDate: base ? e.date : null, confirmSolarDate: dateKey(e),
    repeat: e.repeat, remind: e.remind,
    nextDate: remaining < 0 ? null : dateStr(next), daysUntil: remaining < 0 ? null : remaining,
    daysSinceStart: elapsed === null || elapsed < 0 ? null : elapsed,
    ...(e.type === "birthday" ? { yearKnown: !!base, age: ageOf(e, today), nextAge: nextAgeOf(e, today) } : {}),
    ...(e.type === "anniversary" ? {
      timing: e.timing, startDayOne: e.startDayOne, years: anniversaryYearsOf(e, today),
      countedDays: elapsed === null || elapsed < 0 ? null : elapsed + (e.startDayOne && e.timing === "up" ? 1 : 0),
    } : {}),
  };
}

async function listEntries({ query, type, scope = "active", withinDays, offset = 0, limit = 25 }: Search) {
  const today = todayStart();
  const term = query?.trim().toLowerCase();
  const matches = (await loadEntries())
    .filter((e) => (scope === "all" || e.archived === (scope === "archived")) && (!type || type === e.type) &&
      (!term || e.name.toLowerCase().includes(term) || e.note.toLowerCase().includes(term)))
    .map((e) => describe(e, today))
    .filter((row) => withinDays === undefined || (row.daysUntil !== null && row.daysUntil <= withinDays))
    .sort((a, b) => (a.daysUntil ?? Infinity) - (b.daysUntil ?? Infinity) ||
      (a.daysSinceStart ?? 0) - (b.daysSinceStart ?? 0) || a.id.localeCompare(b.id));
  const entries = matches.slice(offset, offset + limit);
  const end = offset + entries.length;
  return { today: dateStr(today), total: matches.length, entries, nextOffset: end < matches.length ? end : null };
}

async function getEntry(id: string, milestoneDay?: number) {
  const [entry] = await Promise.all([requireEntry(id), loadPrefs()]);
  const today = todayStart();
  let milestone = null;
  if (milestoneDay !== undefined) {
    if (entry.type !== "anniversary") fail("只有纪念日可查累计天数里程碑。", "milestoneDay requires an anniversary.");
    const first = entry.startDayOne && entry.timing === "up" ? 1 : 0;
    const date = addDays(parseDate(entry.date), milestoneDay - first);
    milestone = { day: milestoneDay, date: dateStr(date), daysUntil: diffDays(today, date) };
  }
  return { today: dateStr(today), entry: { ...describe(entry, today), note: entry.note }, milestone, reminders: reminderSettings() };
}

/** 只写白名单字段。拒绝不可能的日期和组合，不走旧数据迁移时的静默回退。 */
function applyFields(base: Entry, fields: Fields): Entry {
  const e = { ...base };
  if (fields.name !== undefined) {
    e.name = fields.name.trim();
    if (!e.name || e.name.length > 60) fail("名称须为 1–60 个字符。", "Use a non-blank name of at most 60 characters.");
  }
  if (fields.note !== undefined) {
    e.note = fields.note.trim();
    if (e.note.length > 200) fail("备注最多 200 个字符。", "Shorten the note to 200 characters.");
  }
  if (fields.remind !== undefined) {
    if (fields.remind.some((day) => !REMIND_OFFSETS.includes(day))) {
      fail("提醒只能选当天或提前 1、3、7 天。", "Use only 0, 1, 3 or 7 in remind.");
    }
    e.remind = normalizeRemind(fields.remind);
  }
  if (fields.repeat !== undefined) e.repeat = fields.repeat;
  if (e.type === "birthday" && e.repeat !== "yearly") fail("生日须每年重复。", "Birthdays must repeat yearly.");
  if (e.type === "anniversary") {
    if (e.repeat !== "none" && e.repeat !== "yearly") fail("纪念日只支持不重复或每年。", "Use none or yearly for anniversaries.");
    e.timing = fields.timing ?? (e.repeat === "yearly" ? e.timing : "up");
    if (e.timing === "down" && e.repeat !== "yearly") fail("周年倒计时须每年重复。", "Counting down requires yearly repeat.");
    if (fields.startDayOne !== undefined) {
      if (e.timing !== "up") fail("正计时才能设置起始日计法。", "Set timing to up before setting startDayOne.");
      e.startDayOne = fields.startDayOne;
    }
  } else if (fields.timing !== undefined || fields.startDayOne !== undefined) {
    fail("只有纪念日可设置计时方式。", "Only anniversaries support timing and startDayOne.");
  }
  if ((fields.calendar && !fields.date) || (base.lunar && fields.date !== undefined && !fields.calendar)) {
    fail("改农历日期或历法时须同时给出 date 和 calendar。", "Supply date and calendar together for lunar dates or calendar changes.");
  }
  if (fields.date !== undefined) {
    const day = fields.date;
    if (isYearlessBirthday({ type: e.type, date: day })) {
      const [month, date] = day.split("-").map(Number);
      e.date = day;
      e.lunar = !fields.calendar || fields.calendar === "solar" ? null : { month, day: date, leap: fields.calendar === "lunar_leap" };
      if (!isValidEntryDate(e)) fail("生日月日无效，请按所选历法填写 MM-DD。", "Use a valid birthday MM-DD in the selected calendar.");
      return e;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) fail("日期须为 YYYY-MM-DD；只有生日可用 MM-DD，不要填占位年份。",
      "Use YYYY-MM-DD, or MM-DD for birthdays only. Never invent a year.");
    const [year, month, date] = day.split("-").map(Number);
    if (!fields.calendar || fields.calendar === "solar") {
      if (!isValidDate(day) || year > 2100) fail("请输入 1900–2100 年有效公历日期。", "Use a valid solar date in 1900–2100.");
      e.date = day;
      e.lunar = null;
    } else {
      const leap = fields.calendar === "lunar_leap";
      const solar = lunarToSolar(year, month, date, leap);
      if (!solar) fail("农历日期无效，请核对 1900–2100 年的月、日和闰月。", "Check the lunar year (1900–2100), month, day and leap month.");
      e.date = dateStr(solar);
      e.lunar = { month, day: date, leap };
    }
  }
  if (e.lunar && (e.type === "countdown" || e.repeat !== "yearly")) {
    fail("仅生日和每年纪念日支持农历；改用公历请传 solar 和公历日期。", "Lunar dates require a birthday or yearly anniversary. Otherwise supply solar and its date.");
  }
  return e;
}

async function refresh(writes = 1) {
  // 为合并后的卡片更新预留一次。其他页面也可能写入，宿主限流仍需单独处理。
  await Promise.all([syncReminders(WRITES_PER_MINUTE - writes - 1), syncCards()]);
}

async function addEntries(rows: NewDay[], confirmCount?: number) {
  if (rows.length < 1 || rows.length > BATCH_LIMIT) fail(`每次添加 1–${BATCH_LIMIT} 项。超出请按原顺序分批，逐批传 confirmCount。`,
    `Add 1–${BATCH_LIMIT} rows per call. Split larger lists in order and pass confirmCount per batch.`);
  if ((rows.length > 1 || confirmCount !== undefined) && confirmCount !== rows.length) {
    fail("未写入。请先让用户核对整批日子，再用 confirmCount 确认输入条数。",
      "Nothing written. Ask the user to review the batch, then set confirmCount to the input row count.");
  }
  const [existing] = await Promise.all([loadEntries(), loadPrefs()]);
  let order = existing.reduce((max, e) => Math.max(max, e.order), 0);
  // 先校验整批，不让一个无效日期造成半批导入。存储按条写，重试跳过已落盘的记录。
  const pending = rows.map((row, i) => {
    try {
      return applyFields({ ...newEntry(row.type, ++order), shape: savedShape() }, row);
    } catch (error) {
      throw new Error(`entries[${i}]: ${(error as Error).message}`);
    }
  });
  const today = todayStart();
  const results = [];
  let created = 0;
  try {
    for (const entry of pending) {
      const duplicate = existing.find((e) => e.type === entry.type && e.name === entry.name && dateKey(e) === dateKey(entry));
      if (!duplicate) {
        await saveEntry(entry);
        existing.push(entry);
        created++;
      }
      results.push({ status: duplicate ? "skipped" : "created", entry: describe(duplicate ?? entry, today) });
    }
  } catch (error) {
    if ((error as { code?: string })?.code === "too_fast") {
      fail(`已限流，已新增 ${created} 项。等 60 秒后从本批第 ${results.length + 1} 项续传，confirmCount 改为剩余条数。`,
        `Rate limited; ${created} created. Wait 60 seconds, resume at row ${results.length + 1} (1-based) and set confirmCount to the remaining count.`);
    }
    fail(`第 ${results.length + 1} 项写入失败，已新增 ${created} 项。请先查询再重试，重复项将跳过。`,
      `Write failed at row ${results.length + 1}; ${created} created. Check the list before retrying; duplicates are skipped.`);
  } finally {
    if (created) await refresh(created);
  }
  return {
    today: dateStr(today), created, results,
    reminders: { ...reminderSettings(), syncPending: remindersPending() },
    ...(rows.length === BATCH_LIMIT && created > 0 ? { nextBatchAfterSeconds: 60 } : {}),
  };
}

async function updateEntry(id: string, fields: Fields) {
  const [base] = await Promise.all([requireEntry(id), loadPrefs()]);
  if (base.archived) fail("请先在设置中恢复该日子。", "Restore the archived entry in Settings first.");
  const draft = applyFields(base, fields);
  const result = await saveEditedEntry(base, draft, async () => false);
  if (result.status !== "saved") fail("日子已被修改或删除，请重新查询。", "Entry changed or was deleted. Run get_entry again.");
  await refresh();
  const today = todayStart();
  return { today: dateStr(today), entry: { ...describe(result.entry, today), note: result.entry.note }, reminders: reminderSettings() };
}

async function deleteEntry(id: string, name: string, date: string) {
  const entry = await requireEntry(id);
  if (entry.name !== name || dateKey(entry) !== date) {
    fail("未删除。请用 get_entry 核对名称和日期，重新确认后照抄 confirmSolarDate。",
      "Not deleted. Check name and date with get_entry, confirm again and copy confirmSolarDate exactly.");
  }
  await removeEntry(id);
  await refresh();
  return { deleted: id };
}

export function registerAgentActions() {
  nt.actions.handle("list_entries", (args) => listEntries(args as Search));
  nt.actions.handle("get_entry", ({ id, milestoneDay }) => getEntry(id as string, milestoneDay as number | undefined));
  nt.actions.handle("add_entries", ({ entries, confirmCount }) => addEntries(entries as NewDay[], confirmCount as number | undefined));
  nt.actions.handle("update_entry", ({ id, ...fields }) => updateEntry(id as string, fields as Fields));
  nt.actions.handle("delete_entry", ({ id, confirmName, confirmSolarDate }) =>
    deleteEntry(id as string, confirmName as string, confirmSolarDate as string));
}
