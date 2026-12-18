/** 本地偏好：上次浏览的分类、图标形状、排序方式与自定义顺序，存在插件自己的存储里。归档已移到设置页，旧偏好里的 archived 会回退到「所有」。 */

import type { IconShape, SortMode } from "./model";

export type Filter = "all" | "anniversary" | "countdown" | "birthday";

/** “接下来”面板的显示样式：list 细线清单（默认），pills 胶囊横滑。 */
export type PanelStyle = "list" | "pills";
export const PANEL_STYLES: PanelStyle[] = ["list", "pills"];

const FILTER_KEY = "pref/filter";
const SHAPE_KEY = "pref/shape";
const USE_BADGE_KEY = "pref/useBadge";
const PANEL_STYLE_KEY = "pref/panelStyle";
const SORT_KEY = "pref/sort";
const CUSTOM_ORDER_KEY = "pref/customOrder";
export const FILTERS: Filter[] = ["all", "anniversary", "countdown", "birthday"];

let storedFilter: Filter = "all";
let storedShape: IconShape = "circle";
let storedUseBadge = true;
let storedPanelStyle: PanelStyle = "list";
let storedSort: SortMode = "timeAsc";
let storedCustomOrder: string[] = [];

function isFilter(v: unknown): v is Filter {
  return typeof v === "string" && (FILTERS as string[]).includes(v);
}

function isSortMode(v: unknown): v is SortMode {
  return v === "custom" || v === "timeAsc" || v === "timeDesc";
}

function isIdList(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === "string");
}

/** 启动时读取；读取失败退回默认值，不阻塞界面。 */
export async function loadPrefs(): Promise<void> {
  const [f, s, b, p, sort, order] = await Promise.all([
    nt.storage.get(FILTER_KEY).catch(() => undefined),
    nt.storage.get(SHAPE_KEY).catch(() => undefined),
    nt.storage.get(USE_BADGE_KEY).catch(() => undefined),
    nt.storage.get(PANEL_STYLE_KEY).catch(() => undefined),
    nt.storage.get(SORT_KEY).catch(() => undefined),
    nt.storage.get(CUSTOM_ORDER_KEY).catch(() => undefined),
  ]);
  storedFilter = isFilter(f) ? f : "all";
  storedShape = s === "rounded" ? "rounded" : "circle";
  storedUseBadge = b !== false;
  storedPanelStyle = p === "pills" ? "pills" : "list";
  storedSort = isSortMode(sort) ? sort : "timeAsc";
  storedCustomOrder = isIdList(order) ? order : [];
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
