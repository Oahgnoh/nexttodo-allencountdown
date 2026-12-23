/** 插件卡片：把「最近一个日子」发布给系统小组件与其他插件页面显示（接口 1.5 nt.cards）。 */

import type { Card } from "@nexttodo/plugin";
import {
  type Display,
  type Entry,
  effectiveRepeat,
  isLunarEntry,
  loadEntries,
  sortedActiveEntries,
  todayStart,
} from "./model";
import {
  dayUnit,
  formatFormDate,
  lang,
  lunarDayName,
  lunarMonthName,
  repeatLabel,
  shortDateLabel,
  t,
} from "./i18n";
import { loadPrefs, savedCardEnabled, savedCustomOrder, savedSort } from "./prefs";

/** 本插件只发布一张卡，名字固定，便于差量更新与撤下。 */
export const CARD_NAME = "next";

/** 宿主字段上限，超出会被拒绝，这里先截断保证安全。 */
const TITLE_MAX = 20;
const VALUE_MAX = 12;
const TEXT_MAX = 200;

function clamp(s: string, max: number): string {
  return [...s].length <= max ? s : [...s].slice(0, max).join("");
}

/** 左上角描述字样：与大字天数连读成「还剩 3 天」「已经 98 天」「就是今天」。 */
function verbOf(d: Display): string {
  if (d.captionKey === "today") return t("cardVerbToday");
  if (d.captionKey === "accumulated" || d.captionKey === "years" || d.captionKey === "elapsed") {
    return t("cardVerbPassed");
  }
  return t("cardVerbLeft");
}

/** 下方说明第 1 行：完整日期与星期；农历条目显示农历及对应公历；周年当天补「第 N 周年」。 */
function dateLine(e: Entry, d: Display): string {
  let line: string;
  if (isLunarEntry(e) && e.lunar) {
    const lunar = `${lunarMonthName(e.lunar.month, e.lunar.leap)}${lunarDayName(e.lunar.day)}`;
    line = lang() === "zh"
      ? `农历${lunar} · ${shortDateLabel(d.target)}`
      : `Lunar ${lunar} · ${shortDateLabel(d.target)}`;
  } else {
    line = formatFormDate(d.target);
  }
  if (d.captionKey === "years" && d.captionArg) {
    line += ` · ${t("cardYearOf", { n: d.captionArg })}`;
  }
  return line;
}

/** 下方说明第 2 行：优先用户备注，未填时回退到重复 / 农历；都没有则留空。 */
function detailLine(e: Entry): string {
  const note = e.note.trim().replace(/\s+/g, " ");
  if (note) return note;
  if (isLunarEntry(e)) return t("repeatYearlyLunar");
  const repeat = effectiveRepeat(e);
  return repeat === "none" ? "" : repeatLabel(repeat, e.type);
}

/** 由主页排序后的第一条（置顶优先、再按当前排序；与「接下来」面板一致）生成卡片内容；没有条目时不发布。 */
export function buildCard(
  entries: Entry[],
  today: Date,
  mode: "custom" | "timeAsc" | "timeDesc",
  customOrder: string[],
): Card | null {
  const first = sortedActiveEntries(entries, today, mode, customOrder)[0];
  if (!first) return null;
  const { entry, display } = first;
  const d = display;

  // 左上角：日子名 + 描述字样（描述与大字天数连读）
  const verb = verbOf(d);
  const nameMax = Math.max(1, TITLE_MAX - [...verb].length - 3);
  const title = `${clamp(entry.name, nameMax)} · ${verb}`;

  // 大字：纯天数，如「3天」「100天」；当天没有天数，留空不占地方
  const value = d.captionKey === "today"
    ? undefined
    : `${d.number}${lang() === "zh" ? "" : " "}${dayUnit(d.number)}`;

  // 下方说明：第 1 行完整日期，第 2 行优先备注、无备注回退重复 / 农历
  const text = clamp([dateLine(entry, d), detailLine(entry)].filter(Boolean).join("\n"), TEXT_MAX);

  return {
    title: clamp(title, TITLE_MAX),
    ...(value ? { value: clamp(value, VALUE_MAX) } : {}),
    text: clamp(text, TEXT_MAX),
  };
}

/** 宿主是否支持插件卡片（接口 1.5 起）。 */
export function cardsSupported(): boolean {
  return typeof (nt as { cards?: { set?: unknown } }).cards?.set === "function";
}

/** 比较两张卡片的内容是否一致，一致则跳过写入（避免重复触发同步）。 */
function sameCard(a: Card | null, b: Card | null): boolean {
  if (!a || !b) return a === b;
  return a.title === b.title && a.text === b.text && a.value === b.value &&
    a.progress === b.progress && a.html === b.html;
}

async function syncOnce(): Promise<void> {
  await loadPrefs();
  const desired = savedCardEnabled()
    ? buildCard(await loadEntries(), todayStart(), savedSort(), savedCustomOrder())
    : null;

  const list = typeof nt.cards.list === "function" ? await nt.cards.list() : [];
  const current = list.find((x) => x.name === CARD_NAME)?.card ?? null;
  if (sameCard(current, desired)) return;
  await nt.cards.set(CARD_NAME, desired);
}

let busy = false;
let rerun = false;
let waiters: Array<() => void> = [];

/** 同步本插件卡片：与宿主已发布卡片做差量更新，同一页面内并发调用合并为一轮加最多一轮补刷。 */
export function syncCards(): Promise<void> {
  if (!cardsSupported()) return Promise.resolve();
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
        console.warn("[countdown] 同步插件卡片失败", err);
      } finally {
        busy = false;
        const list = waiters;
        waiters = [];
        for (const done of list) done();
      }
    })();
  });
}

export interface CardStatus {
  supported: boolean;
  enabled: boolean;
  card: Card | null;
}

/** 设置页用：宿主是否支持卡片、开关状态，以及当前已发布的卡片（用于展示预览）。 */
export async function cardStatus(): Promise<CardStatus> {
  const supported = cardsSupported();
  const enabled = savedCardEnabled();
  if (!supported || !enabled) return { supported, enabled, card: null };
  const list = typeof nt.cards.list === "function" ? await nt.cards.list() : [];
  return { supported, enabled, card: list.find((x) => x.name === CARD_NAME)?.card ?? null };
}
