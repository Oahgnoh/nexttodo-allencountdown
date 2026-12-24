/** 本地偏好：上次浏览的分类、图标形状、排序方式、自定义顺序与提醒设置，存在插件自己的存储里。归档已移到设置页，旧偏好里的 archived 会回退到「所有」。 */

import type { IconShape, SortMode } from "./model";

export type Filter = "all" | "anniversary" | "countdown" | "birthday";

/** “接下来”面板的显示样式：list 细线清单（默认），pills 胶囊横滑。 */
export type PanelStyle = "list" | "pills";
export const PANEL_STYLES: PanelStyle[] = ["list", "pills"];

const FILTER_KEY = "pref/filter";
const SHAPE_KEY = "pref/shape";
const USE_BADGE_KEY = "pref/useBadge";
const PANEL_STYLE_KEY = "pref/panelStyle";
const PANEL_HEADER_KEY = "pref/panelHeader";
const SORT_KEY = "pref/sort";
const CUSTOM_ORDER_KEY = "pref/customOrder";
const REMIND_ENABLED_KEY = "pref/remindEnabled";
const REMIND_TIME_KEY = "pref/remindTime";
const CARD_ENABLED_KEY = "pref/cardEnabled";
const CARD_ENTRY_KEYS = ["pref/cardEntry1", "pref/cardEntry2", "pref/cardEntry3"] as const;
const CARD_ENTRY_LEGACY_KEY = "pref/cardEntry";
/** 卡片槽位数：与主页置顶上限一致。 */
export const CARD_SLOTS = 3;
export const FILTERS: Filter[] = ["all", "anniversary", "countdown", "birthday"];

let storedFilter: Filter = "all";
let storedShape: IconShape = "circle";
let storedUseBadge = true;
let storedPanelStyle: PanelStyle = "list";
let storedPanelHeader = true;
let storedSort: SortMode = "timeAsc";
let storedCustomOrder: string[] = [];
let storedRemindEnabled = true;
let storedRemindTime = "09:00";
let storedCardEnabled = true;
/** 每张卡片固定展示的条目 id；空串表示「自动 · 对应置顶第 N 个日子」。 */
let storedCardEntries: string[] = ["", "", ""];

function isFilter(v: unknown): v is Filter {
  return typeof v === "string" && (FILTERS as string[]).includes(v);
}

function isSortMode(v: unknown): v is SortMode {
  return v === "custom" || v === "timeAsc" || v === "timeDesc";
}

function isIdList(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === "string");
}

/** 提醒时间必须是 24 小时制 HH:MM，否则退回默认 09:00。 */
export function normalizeRemindTime(v: unknown): string {
  return typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : "09:00";
}

/** 启动时读取；读取失败退回默认值，不阻塞界面。 */
export async function loadPrefs(): Promise<void> {
  const [f, s, b, p, header, sort, order, remindOn, remindTime, cardOn, e1, e2, e3, legacy] = await Promise.all([
    nt.storage.get(FILTER_KEY).catch(() => undefined),
    nt.storage.get(SHAPE_KEY).catch(() => undefined),
    nt.storage.get(USE_BADGE_KEY).catch(() => undefined),
    nt.storage.get(PANEL_STYLE_KEY).catch(() => undefined),
    nt.storage.get(PANEL_HEADER_KEY).catch(() => undefined),
    nt.storage.get(SORT_KEY).catch(() => undefined),
    nt.storage.get(CUSTOM_ORDER_KEY).catch(() => undefined),
    nt.storage.get(REMIND_ENABLED_KEY).catch(() => undefined),
    nt.storage.get(REMIND_TIME_KEY).catch(() => undefined),
    nt.storage.get(CARD_ENABLED_KEY).catch(() => undefined),
    nt.storage.get(CARD_ENTRY_KEYS[0]).catch(() => undefined),
    nt.storage.get(CARD_ENTRY_KEYS[1]).catch(() => undefined),
    nt.storage.get(CARD_ENTRY_KEYS[2]).catch(() => undefined),
    nt.storage.get(CARD_ENTRY_LEGACY_KEY).catch(() => undefined),
  ]);
  storedFilter = isFilter(f) ? f : "all";
  storedShape = s === "rounded" ? "rounded" : "circle";
  storedUseBadge = b !== false;
  storedPanelStyle = p === "pills" ? "pills" : "list";
  storedPanelHeader = header !== false;
  storedSort = isSortMode(sort) ? sort : "timeAsc";
  storedCustomOrder = isIdList(order) ? order : [];
  storedRemindEnabled = remindOn !== false;
  storedRemindTime = normalizeRemindTime(remindTime);
  storedCardEnabled = cardOn !== false;
  const entries = [e1, e2, e3].map((v) => (typeof v === "string" ? v : ""));
  // 旧版只有一个 pref/cardEntry：迁到第 1 张卡，避免老用户升级后丢失指定
  if (!entries[0] && typeof legacy === "string" && legacy) entries[0] = legacy;
  storedCardEntries = entries;
}

export function savedFilter(): Filter {
  return storedFilter;
}

export function saveFilter(f: Filter): void {
  storedFilter = f;
  void nt.storage.set(FILTER_KEY, f).catch(() => {});
}

/** 新建时默认采用的图标形状：上一次在表单里选过的形状，缺省为圆形。 */
export function savedShape(): IconShape {
  return storedShape;
}

export function saveShape(shape: IconShape): void {
  if (storedShape === shape) return;
  storedShape = shape;
  void nt.storage.set(SHAPE_KEY, shape).catch(() => {});
}

/** 是否启用周岁 / 周年徽章：缺省启用，关闭时按旧版文字方式展示。 */
export function savedUseBadge(): boolean {
  return storedUseBadge;
}

export function saveUseBadge(on: boolean): void {
  if (storedUseBadge === on) return;
  storedUseBadge = on;
  void nt.storage.set(USE_BADGE_KEY, on).catch(() => {});
}

/** “接下来”面板样式：缺省为细线清单。 */
export function savedPanelStyle(): PanelStyle {
  return storedPanelStyle;
}

export function savePanelStyle(style: PanelStyle): void {
  if (storedPanelStyle === style) return;
  storedPanelStyle = style;
  void nt.storage.set(PANEL_STYLE_KEY, style).catch(() => {});
}

/** “接下来”面板是否显示标题栏（标题与右上角「全部」）；缺省显示。 */
export function savedPanelHeader(): boolean {
  return storedPanelHeader;
}

export function savePanelHeader(on: boolean): void {
  if (storedPanelHeader === on) return;
  storedPanelHeader = on;
  void nt.storage.set(PANEL_HEADER_KEY, on).catch(() => {});
}

/** 列表排序方式：缺省为时间正序（与旧版的临近优先顺序一致）。 */
export function savedSort(): SortMode {
  return storedSort;
}

export function saveSort(mode: SortMode): void {
  if (storedSort === mode) return;
  storedSort = mode;
  void nt.storage.set(SORT_KEY, mode).catch(() => {});
}

/** 自定义排序保存的条目 id 顺序；未记录的新条目由 effectiveCustomOrder 按创建顺序排到末尾。 */
export function savedCustomOrder(): string[] {
  return storedCustomOrder;
}

export function saveCustomOrder(ids: string[]): void {
  if (ids.length === storedCustomOrder.length && ids.every((id, i) => id === storedCustomOrder[i])) return;
  storedCustomOrder = ids.slice();
  void nt.storage.set(CUSTOM_ORDER_KEY, ids).catch(() => {});
}

/** 日期提醒总开关：默认开启，可在设置页关闭；关闭后会收回本插件排程的所有通知。 */
export function savedRemindEnabled(): boolean {
  return storedRemindEnabled;
}

export function saveRemindEnabled(on: boolean): void {
  if (storedRemindEnabled === on) return;
  storedRemindEnabled = on;
  void nt.storage.set(REMIND_ENABLED_KEY, on).catch(() => {});
}

/** 默认提醒时间（HH:MM），默认 09:00；各条目按所选提前档位在这天发出。 */
export function savedRemindTime(): string {
  return storedRemindTime;
}

export function saveRemindTime(time: string): void {
  const next = normalizeRemindTime(time);
  if (storedRemindTime === next) return;
  storedRemindTime = next;
  void nt.storage.set(REMIND_TIME_KEY, next).catch(() => {});
}

/** 插件卡片总开关：默认开启，关闭后撤下本插件发布的卡片。 */
export function savedCardEnabled(): boolean {
  return storedCardEnabled;
}

export function saveCardEnabled(on: boolean): void {
  if (storedCardEnabled === on) return;
  storedCardEnabled = on;
  void nt.storage.set(CARD_ENABLED_KEY, on).catch(() => {});
}

/** 第 slot 张卡片固定展示的条目 id：空串表示自动（对应置顶第 slot+1 个日子）。 */
export function savedCardEntry(slot: number): string {
  return storedCardEntries[slot] ?? "";
}

export function saveCardEntry(slot: number, id: string): void {
  const i = Math.max(0, Math.min(CARD_SLOTS - 1, slot));
  if (storedCardEntries[i] === id) return;
  storedCardEntries[i] = id;
  void nt.storage.set(CARD_ENTRY_KEYS[i], id).catch(() => {});
}
