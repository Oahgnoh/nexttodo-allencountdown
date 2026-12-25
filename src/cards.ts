/** 插件卡片：按 1.6 自绘 html 发布三张单卡与一张「主页前三项列表」卡给系统小组件与其他插件页面。 */

import type { Card } from "@nexttodo/plugin";
import {
  type Display,
  type Entry,
  effectiveRepeat,
  isLunarEntry,
  loadEntries,
  normalizeColor,
  sortedActiveEntries,
  todayStart,
} from "./model";
import { ICON_PATHS, normalizeIcon } from "./icons";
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
import { loadPrefs, savedCardEnabled, savedCardEntry, savedCustomOrder, savedSort } from "./prefs";

/** 本插件发布四张卡：前三张单卡（与置顶上限一致，可分别指定日子）+ 一张主页前三项列表卡。
 *  名字固定，便于差量更新与撤下。 */
export const CARD_NAMES = ["card-1", "card-2", "card-3", "card-list"] as const;
/** 可单独配置展示日子的单卡数量；列表卡随总开关默认发布，不占配置槽位。 */
export const CARD_SLOTS = 3;
/** 卡片标题前缀，便于用户在系统的「选择卡片」列表里区分前三张。 */
export const cardIndexPrefix = (slot: number): string => `${slot + 1} · `;

/** 宿主字段上限，超出会被拒绝，这里先截断保证安全。 */
const TITLE_MAX = 20;
const VALUE_MAX = 12;
const TEXT_MAX = 200;
const HTML_MAX = 16 * 1024;

function clamp(s: string, max: number): string {
  return [...s].length <= max ? s : [...s].slice(0, max).join("");
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => (
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&#39;"
  ));
}

/** 语义说明：与主页一致（距生日 / 距目标日 / 距 N 周年 / 累计 / 已过）；当天与周年当天沿用短字样。 */
function statusLabel(d: Display): string {
  switch (d.captionKey) {
    case "today": return t("cardVerbToday");
    case "years": return t("cardVerbPassed");
    case "accumulated": return t("cardPillAccumulated");
    case "elapsed": return t("cardPillElapsed");
    case "notYet": return t("cardPillNotYet");
    case "toYears": return t("cardPillToYears", { n: d.captionArg ?? 0 });
    case "toBirthday": return t("cardPillToBirthday");
    default: return t("cardPillRemaining");
  }
}

/** 胶囊：当天已由大字「就是今天」说明、周年当天已由大字「第 N 周年」说明，不再重复挂胶囊；
 *  已过 N 周年的累计纪念日大字显示累计天数，周年信息改由胶囊承载。 */
function pillOf(d: Display): string {
  if (d.captionKey === "today") return "";
  if (d.captionKey === "years") return d.number ? t("cardYearOf", { n: d.captionArg ?? 0 }) : "";
  return statusLabel(d);
}

/** 下方说明第 1 行：完整日期与星期；农历条目显示农历及对应公历；周年当天补「第 N 周年」。
 *  withYears=false 供自绘 HTML 用（周年信息已由胶囊承载，避免重复）。 */
function dateLine(e: Entry, d: Display, withYears = true): string {
  let line: string;
  if (isLunarEntry(e) && e.lunar) {
    const lunar = `${lunarMonthName(e.lunar.month, e.lunar.leap)}${lunarDayName(e.lunar.day)}`;
    line = lang() === "zh"
      ? `农历${lunar} · ${shortDateLabel(d.target)}`
      : `Lunar ${lunar} · ${shortDateLabel(d.target)}`;
  } else {
    line = formatFormDate(d.target);
  }
  if (withYears && d.captionKey === "years" && d.captionArg) {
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

/** 大字内容：有天数时显示「数字 + 天」，当天 / 周年当天显示文字短语。 */
function countHtml(d: Display): string {
  const word = d.captionKey === "today" || (d.captionKey === "years" && !d.number);
  return word
    ? escapeHtml(d.captionKey === "years" && d.captionArg
      ? t("cardYearOf", { n: d.captionArg })
      : t("cardVerbToday"))
    : `<b>${escapeHtml(d.number)}</b><span>${escapeHtml(dayUnit(d.number))}</span>`;
}

/** 桌面卡片由宿主按内容决定行高，小组件则给卡片固定高度。
 *  `.dsizer` 用一份不参与辅助技术的副本来撑开自动行高；`.dfit` 在同一高度内
 *  按容器高度排版，让矮小组件仍能收起次要信息，而不必给桌面卡片强加固定高度。 */
function frameCard(body: string): string {
  return `<div class="dwrap"><div class="dfit">${body}</div>`
    + `<div class="dsizer" aria-hidden="true">${body}</div></div>`;
}

/** 自绘卡片 HTML：圆形图标徽章 + 左侧淡染渐变 + 同色胶囊 + 大数字 + 日期/备注。 */
export function cardHtml(e: Entry, d: Display): string {
  const color = normalizeColor(e.color, e.type);
  const icon = ICON_PATHS[normalizeIcon(e.icon, e.type)] ?? ICON_PATHS.heart;
  const pill = pillOf(d);
  const word = d.captionKey === "today" || (d.captionKey === "years" && !d.number);
  const date = dateLine(e, d, false);
  const detail = detailLine(e);

  return frameCard(`<div class="dcard a-${color}">`
    + `<div class="dtop"><div class="dbadge"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg></div>`
    + `<div class="dhead"><div class="dname">${escapeHtml(e.name)}</div>`
    + (pill ? `<span class="dpill">${escapeHtml(pill)}</span>` : "")
    + `</div></div>`
    + `<div class="dmid"><div class="dnum${word ? " word" : ""}">${countHtml(d)}</div></div>`
    + `<div class="dsub"><span class="ddate">${escapeHtml(date)}</span>`
    + (detail ? `<span class="dnote">${escapeHtml(detail)}</span>` : "")
    + `</div></div>`);
}

/** 列表卡 HTML：三行等高均分，每行「圆形徽章 + 名字/语义胶囊 + 天数 + 日期副行」，按条目配色。 */
export function listCardHtml(rows: Array<{ entry: Entry; display: Display }>): string {
  return frameCard(`<div class="lcard">` + rows.map(({ entry, display: d }) => {
    const color = normalizeColor(entry.color, entry.type);
    const icon = ICON_PATHS[normalizeIcon(entry.icon, entry.type)] ?? ICON_PATHS.heart;
    const pill = pillOf(d);
    const word = d.captionKey === "today" || (d.captionKey === "years" && !d.number);
    return `<div class="lrow a-${color}">`
      + `<div class="lbadge"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg></div>`
      + `<div class="lmain"><div class="ltop"><span class="lname">${escapeHtml(entry.name)}</span>`
      + (pill ? `<span class="lpill">${escapeHtml(pill)}</span>` : "")
      + `</div><div class="lsub">${escapeHtml(dateLine(entry, d, false))}</div></div>`
      + `<div class="lnum${word ? " word" : ""}">${countHtml(d)}</div></div>`;
  }).join("") + `</div>`);
}

/** 生成单张卡片内容：默认取主页排序后的第 slot+1 条（置顶优先、再按当前排序）；
 *  若 pinnedId 指定了某条未归档日子则展示那一条，找不到（被删除 / 归档）时回退该槽位的默认条目；
 *  没有对应条目时不发布。indexPrefix 为卡片标题序号，方便在系统选卡列表里区分。 */
export function buildCard(
  entries: Entry[],
  today: Date,
  mode: "custom" | "timeAsc" | "timeDesc",
  customOrder: string[],
  pinnedId = "",
  slot = 0,
  indexPrefix = "",
): Card | null {
  const rows = sortedActiveEntries(entries, today, mode, customOrder);
  const picked = pinnedId ? rows.find((r) => r.entry.id === pinnedId) : undefined;
  const target = picked ?? rows[slot];
  if (!target) return null;
  const { entry, display } = target;
  const d = display;

  // 标题：序号 + 日子名 + 语义说明（距生日 / 距目标日 / 距 N 周年 / 累计 / 已过）
  const label = statusLabel(d);
  const nameMax = Math.max(1, TITLE_MAX - [...label].length - [...indexPrefix].length - 3);
  const title = `${indexPrefix}${clamp(entry.name, nameMax)} · ${label}`;

  // 大字：纯天数，如「3天」「100天」；当天没有天数，留空不占地方
  const value = d.number
    ? `${d.number}${lang() === "zh" ? "" : " "}${dayUnit(d.number)}`
    : undefined;

  // 下方说明：第 1 行完整日期，第 2 行优先备注、无备注回退重复 / 农历
  const text = clamp([dateLine(entry, d), detailLine(entry)].filter(Boolean).join("\n"), TEXT_MAX);

  const html = clamp(cardHtml(entry, d), HTML_MAX);

  return {
    title: clamp(title, TITLE_MAX),
    ...(value ? { value: clamp(value, VALUE_MAX) } : {}),
    text: clamp(text, TEXT_MAX),
    html,
  };
}

/** 一次生成三张单卡（与置顶日子一一对应）；日子不足时靠后的槽位返回 null 撤下。 */
export function buildCards(
  entries: Entry[],
  today: Date,
  mode: "custom" | "timeAsc" | "timeDesc",
  customOrder: string[],
  pinnedIds: string[] = [],
): Array<Card | null> {
  return Array.from({ length: CARD_SLOTS }, (_, slot) =>
    buildCard(entries, today, mode, customOrder, pinnedIds[slot] ?? "", slot, cardIndexPrefix(slot)),
  );
}

/** 列表卡：按主页排序取前三项日子竖排显示，随总开关默认发布，无需单独配置。 */
export function buildListCard(
  entries: Entry[],
  today: Date,
  mode: "custom" | "timeAsc" | "timeDesc",
  customOrder: string[],
): Card | null {
  const rows = sortedActiveEntries(entries, today, mode, customOrder).slice(0, 3);
  if (!rows.length) return null;
  const text = clamp(rows.map(({ entry, display: d }) => [
    entry.name,
    d.number ? `${d.number}${lang() === "zh" ? "" : " "}${dayUnit(d.number)}` : t("cardVerbToday"),
    statusLabel(d),
  ].filter(Boolean).join(" · ")).join("\n"), TEXT_MAX);
  return {
    title: clamp(t("cardListTitle"), TITLE_MAX),
    text,
    html: clamp(listCardHtml(rows), HTML_MAX),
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
  const entries = await loadEntries();
  const today = todayStart();
  const sort = savedSort();
  const order = savedCustomOrder();
  const enabled = savedCardEnabled();
  const desired = enabled
    ? [
      ...buildCards(entries, today, sort, order, Array.from({ length: CARD_SLOTS }, (_, slot) => savedCardEntry(slot))),
      buildListCard(entries, today, sort, order),
    ]
    : CARD_NAMES.map(() => null);

  const list = typeof nt.cards.list === "function" ? await nt.cards.list() : [];
  const current = new Map(list.map((x) => [x.name, x.card]));
  const diff: Record<string, Card | null> = {};
  // 撤下旧版遗留的卡片（如 v1.50.0 及之前的单卡 "next"），避免升级后多出一张
  for (const { name } of list) {
    if (!(CARD_NAMES as readonly string[]).includes(name)) diff[name] = null;
  }
  CARD_NAMES.forEach((name, slot) => {
    const want = desired[slot];
    const have = current.get(name) ?? null;
    if (!sameCard(have, want)) diff[name] = want;
  });
  if (Object.keys(diff).length) await nt.cards.set(diff);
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
  cards: Array<Card | null>;
}

/** 设置页用：宿主是否支持卡片、开关状态，以及当前已发布的四张卡片（用于展示预览）。 */
export async function cardStatus(): Promise<CardStatus> {
  const supported = cardsSupported();
  const enabled = savedCardEnabled();
  if (!supported || !enabled) return { supported, enabled, cards: [] };
  const list = typeof nt.cards.list === "function" ? await nt.cards.list() : [];
  const current = new Map(list.map((x) => [x.name, x.card]));
  return { supported, enabled, cards: CARD_NAMES.map((name) => current.get(name) ?? null) };
}

/** 设置页状态预览用：第 4 张是列表卡，不是可配置槽位。 */
export const isListCardSlot = (slot: number): boolean => slot >= CARD_SLOTS;
