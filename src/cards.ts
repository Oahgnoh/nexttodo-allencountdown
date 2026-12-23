/** 插件卡片：把主页排序后的前三条日子发布给系统小组件与其他插件页面显示（接口 1.5 nt.cards）。 */

import type { Card } from "@nexttodo/plugin";
import {
  type Display,
  type Entry,
  loadEntries,
  sortedActiveEntries,
  todayStart,
} from "./model";
import { t } from "./i18n";
import { loadPrefs, savedCardEnabled, savedCustomOrder, savedSort } from "./prefs";

/** 本插件只发布一张卡，名字固定，便于差量更新与撤下。 */
export const CARD_NAME = "next";

/** 与主页「接下来」面板一致，展示前三条。 */
export const CARD_ROWS = 3;

/** 宿主字段上限，超出会被拒绝，这里先截断保证安全。 */
const TITLE_MAX = 20;
const TEXT_MAX = 200;
const HTML_MAX = 4096;

function clamp(s: string, max: number): string {
  return [...s].length <= max ? s : [...s].slice(0, max).join("");
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

interface CardRow {
  name: string;
  status: string;
}

/** 单条日子的卡片短语，与主页卡片的数字/文案口径一致。 */
function rowStatus(d: Display): string {
  if (d.captionKey === "years" && d.captionArg) return t("cardYearOf", { n: d.captionArg });
  if (d.captionKey === "today") return t("cardToday");
  if (d.captionKey === "accumulated" || d.captionKey === "elapsed") {
    return d.number === "1" ? t("cardDaysPassedOne") : t("cardDaysPassed", { n: d.number });
  }
  return d.number === "1" ? t("cardDaysLeftOne") : t("cardDaysLeft", { n: d.number });
}

/** 自绘内容：只画三条日子，不画标题行；有 html 时宿主只画它，因此左上角不会出现插件标题。 */
function buildHtml(rows: CardRow[]): string {
  const lines = rows
    .map(({ name, status }) =>
      `<div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;line-height:1.5">` +
      `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(name)}</span>` +
      `<span style="white-space:nowrap"><b>${esc(status)}</b></span></div>`,
    )
    .join("");
  return `<div style="display:flex;flex-direction:column;gap:6px">${lines}</div>`;
}

/**
 * 由主页排序后的前三条（置顶优先、再按当前排序）生成卡片内容；没有条目时不发布。
 * title 必填且手机「插件卡片」小组件不画 html，因此用第一条日子名代替插件名，
 * 桌面卡片视图与其他插件页面则通过 html 只画三条日子，不留左上角标题。
 */
export function buildCard(
  entries: Entry[],
  today: Date,
  mode: "custom" | "timeAsc" | "timeDesc",
  customOrder: string[],
): Card | null {
  const rows: CardRow[] = sortedActiveEntries(entries, today, mode, customOrder)
    .slice(0, CARD_ROWS)
    .map(({ entry, display }) => ({ name: clamp(entry.name, 24), status: rowStatus(display) }));
  if (!rows.length) return null;

  const text = clamp(rows.map((r) => `${r.name} · ${r.status}`).join("\n"), TEXT_MAX);
  const html = buildHtml(rows);
  const card: Card = {
    title: clamp(rows[0].name, TITLE_MAX) || "·",
    text,
  };
  if (new TextEncoder().encode(html).length <= HTML_MAX) card.html = html;
  return card;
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
