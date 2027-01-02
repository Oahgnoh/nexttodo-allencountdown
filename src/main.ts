import "./base.css";
import "./entry-shared.css";
import "./style.css";
import {
  type Display,
  type Entry,
  type EntryType,
  ageOf,
  anniversaryYearsOf,
  cardDisplayOf,
  dateStr,
  defaultIcon,
  diffDays,
  effectiveRepeat,
  isLunarEntry,
  isYearlessBirthday,
  effectiveCustomOrder,
  loadEntries,
  mergeCustomOrder,
  newEntry,
  nextAgeOf,
  nextAnniversaryOf,
  normalizeBadge,
  normalizeColor,
  normalizeShape,
  parseDate,
  removeEntry,
  saveEntry,
  SORT_MODES,
  sortedActiveEntries,
  type SortMode,
  todayStart,
} from "./model";
import {
  dayUnit,
  formatCardDate,
  formatFormDate,
  lang,
  lunarLabelWithYear,
  previewText,
  repeatLabel,
  t,
  tabLabel,
} from "./i18n";
import { solarToLunar } from "./lunar";
import { entryDateLabel } from "./entry-date";
import { iconEl, normalizeIcon } from "./icons";
import { syncContext } from "./env";
import { cap, el, ntEl } from "./dom";
import { runFormDialog } from "./form-dialog-data";
import { stampBadge } from "./badge";
import { zodiacPill } from "./zodiac-badge";
import {
  FILTERS,
  type Filter,
  loadPrefs,
  savedCustomOrder,
  savedFilter,
  savedShape,
  savedSort,
  savedUseBadge,
  saveCustomOrder,
  saveFilter,
  saveSort,
} from "./prefs";
import { installNeutralTokens } from "./neutral";
import { syncReminders, takeReminderTap } from "./reminders";
import { syncCards } from "./cards";

installNeutralTokens();

const app = document.querySelector<HTMLElement>("#app")!;

/** 宽度够放完整英文分类名（原生分段控件四列等宽）。 */
const wideQuery = window.matchMedia("(min-width: 480px)");

let entries: Entry[] = [];
/** 条目是否已完成首次读取：未就绪时只画骨架，绝不把「还没读到」误报成「还没有日子」。 */
let dataReady = false;
/** 首屏骨架换成真实列表时只播一次轻柔入场，后续数据刷新不再重播。 */
let firstListPaint = true;
/** 上次绘制时的数据签名（日期 + 条目内容）：数据事件/回前台重读后若没变化就不重绘，避免无谓重建与闪动。 */
let entriesSignature: string | null = null;
let filter: Filter = "all";
/** 当前排序方式：缺省为时间正序（与旧版顺序一致），选择自定义时读取保存的拖动顺序。 */
let sortMode: SortMode = "timeAsc";

/** 当前正在查看详情的条目。 */
let detail: Entry | null = null;

/** 新建或编辑由宿主对话框承载；主页只记录是否打开。 */
let formOpen = false;

/** 关闭详情后把焦点还给触发它的卡片。 */
let restoreFocusId: string | null = null;

/** 仅在首次打开详情时播放入场动画；数据刷新重绘不重播，避免闪动。 */
let detailEnter = false;

/** 主页列表的滚动位置：详情打开时主页不渲染，关闭后恢复到原位。 */
let listScroll = 0;

/** 底部内联撤销条：删除、归档或放弃草稿后保留一小段时间，点按钮可原样恢复。 */
interface UndoAction {
  message: string;
  label: string;
  run: () => Promise<void> | void;
}
let undoAction: UndoAction | null = null;
let undoTimer = 0;
const UNDO_MS = 6000;

/** 浮层对应的浏览器历史记录栈，让手机返回手势逐层关闭浮层而不是退出插件。 */
const HISTORY_KEY = "countdownOverlay";
const overlayTokens: string[] = [];
/** 注册给宿主 nt.ui.onBack 的释放函数（接口 1.2）；返回的撤销函数用于界面主动关闭时退掉这一层。 */
const backReleases = new Map<string, () => void>();
let detailToken: string | null = null;
let overlaySeq = 0;
let droppingHistory = false;

/** 宿主界面提示 / 确认：优先用 nt.ui，旧宿主或测试环境优雅降级。 */
function toast(text: string) {
  try {
    const p = nt.ui?.toast?.(text);
    if (p && typeof p.catch === "function") void p.catch(() => {});
  } catch {}
}

async function confirmDialog(text: string): Promise<boolean> {
  try {
    if (typeof nt.ui?.confirm === "function") return await nt.ui.confirm(text);
  } catch {}
  return window.confirm(text);
}

/** 返回手势 / 返回键的统一出口：宿主 nt.ui.onBack 与旧版 history 回退共用。 */
function handleOverlayBack() {
  if (formOpen) return;
  const top = overlayTokens.pop();
  if (!top) return;
  backReleases.delete(top);
  if (closeActions) {
    closeActions();
    // 详情页上的操作菜单不单独占用宿主返回层（否则宿主顶栏返回按钮文字会变成条目名），
    // 宿主这次弹出的是详情层，这里把详情层补回去，停留在详情页
    if (detail) detailToken = pushOverlayEntry(detail.name);
  } else if (detail) {
    detailToken = null;
    closeDetailInternal();
  }
}

/**
 * 打开详情、菜单或表单时压入一层返回栈。接口 1.2 起交给宿主 nt.ui.onBack 接管，
 * 手机系统返回键/手势由宿主召回；旧宿主退回 history.pushState（沙箱 origin 为 null，不能带 URL）。
 */
function pushOverlayEntry(title?: string): string | null {
  const token = `overlay-${++overlaySeq}`;
  if (typeof nt.ui?.onBack === "function") {
    try {
      const release = nt.ui.onBack(() => handleOverlayBack(), title ? { title } : undefined);
      backReleases.set(token, release);
      overlayTokens.push(token);
      return token;
    } catch {
      // 宿主不支持或已超过层数上限时退回 history 方案
    }
  }
  try {
    history.pushState({ [HISTORY_KEY]: token }, "");
    overlayTokens.push(token);
    return token;
  } catch {
    return null;
  }
}

/** 由界面主动关闭某一层浮层时，退掉对应的返回层；已被返回手势关闭的层不会重复处理。 */
function dropOverlayEntry(token: string | null) {
  if (!token) return;
  const idx = overlayTokens.lastIndexOf(token);
  if (idx < 0) return;
  overlayTokens.splice(idx, 1);
  const release = backReleases.get(token);
  if (release) {
    backReleases.delete(token);
    try {
      release();
    } catch {}
    return;
  }
  const state = history.state as Record<string, unknown> | null;
  // 当前历史条目已不是这一层（宿主导航或已被返回），不要再 back，避免误退出插件
  if (!state || state[HISTORY_KEY] !== token) return;
  droppingHistory = true;
  try {
    history.back();
  } catch {
    droppingHistory = false;
  }
  // 若浏览器没有派发 popstate，也别让这个标记影响之后的返回手势
  window.setTimeout(() => {
    droppingHistory = false;
  }, 400);
}

/** 按创建顺序给新条目一个递增序号。 */
function nextOrder(): number {
  return entries.reduce((m, e) => Math.max(m, e.order), 0) + 1;
}

/** 分类筛选 + 当前排序方式；置顶项始终独立成组排在最前，不与非置顶混排。 */
function visibleEntries(today: Date): { entry: Entry; display: Display }[] {
  // 每条的展示数据只算一次，排序与渲染共用；归档项不进入主页列表，统一在设置页管理
  return sortedActiveEntries(entries, today, sortMode, savedCustomOrder()).filter(
    ({ entry }) => filter === "all" || entry.type === filter,
  );
}

function draw(opts: { keepScroll?: boolean; rebuild?: boolean } = {}) {
  const modalOpen = Boolean(detail);
  if (detail) {
    // 详情是整页视图：只渲染详情，透明背景直接透出宿主主题
    const prevOverlay = app.querySelector<HTMLElement>(".detail-overlay");
    const prevScroll = prevOverlay ? prevOverlay.scrollTop : 0;
    const root = el("div", "page page-modal");
    const overlay = detailView();
    root.append(overlay, undoHost());
    app.replaceChildren(root);
    // 数据刷新 / 编辑保存重绘时回到原来的阅读位置，不重置到顶部
    if (prevScroll > 0) overlay.scrollTop = prevScroll;
  } else {
    // 主页已渲染时只换列表：保留分段控件与悬浮按钮，避免无谓重建与状态丢失
    let root = opts.rebuild ? null : app.querySelector<HTMLElement>(".page:not(.page-modal)");
    if (!root) {
      root = el("div", "page");
      root.classList.toggle("sort-custom", sortMode === "custom");
      root.append(filterBar(), listHost(), undoHost(), fab());
      app.replaceChildren(root);
    } else {
      updateList(root);
    }
  }
  renderUndo();
  // 列表局部更新后，把分段控件的选中态与当前分类对齐（例如保存后自动切回「所有」）
  syncSeg();
  document.body.classList.toggle("modal-open", modalOpen);
  // 详情返回或列表重绘后回到记录的滚动位置（列表在独立滚动区内）
  setListScroll(opts.keepScroll ? listScroll : 0);
}

/** 主页列表的滚动容器（选择栏固定在它上方，不随滚动移动）。 */
function listScroller(): HTMLElement | null {
  return app.querySelector<HTMLElement>(".page:not(.page-modal) .list-host");
}

function listScrollTop(): number {
  return listScroller()?.scrollTop ?? 0;
}

function setListScroll(top: number) {
  const scroller = listScroller();
  if (scroller) scroller.scrollTop = top;
  else window.scrollTo(0, top);
}

/** 切换分类时给新列表一个方向感的入场过渡：向右切从左滑入，向左切从右滑入。 */
function animateListSwitch(dir: "next" | "prev") {
  const node = app.querySelector<HTMLElement>(".list");
  if (!node) return;
  const cls = dir === "next" ? "switch-next" : "switch-prev";
  node.classList.add(cls);
  node.addEventListener(
    "animationend",
    () => node.classList.remove("switch-next", "switch-prev"),
    { once: true },
  );
}

/** 只刷新列表区域（分类切换、数据变化、保存删除后）；键盘焦点在卡片上时保持住。 */
function updateList(root: ParentNode = app) {
  // 列表被重建前先结束进行中的拖动，避免拖动状态留在已移除的节点上
  if (drag) cancelDrag();
  const pageRoot =
    root instanceof HTMLElement && root.classList.contains("page")
      ? root
      : app.querySelector<HTMLElement>(".page:not(.page-modal)");
  pageRoot?.classList.toggle("sort-custom", sortMode === "custom");
  syncSortButton();
  const active = document.activeElement as HTMLElement | null;
  const focusedId = active?.classList.contains("card") ? active.dataset.id ?? null : null;
  // 保存后的程序化焦点（quiet-focus）在列表重绘时也要延续，避免宿主数据事件触发刷新后焦点框重新出现
  const quiet = Boolean(focusedId && active?.classList.contains("quiet-focus"));
  const host = root.querySelector<HTMLElement>(".list-host");
  if (host) {
    const fresh = list(todayStart());
    const old = host.querySelector(".list");
    if (old) old.replaceWith(fresh);
    else host.prepend(fresh);
  }
  if (focusedId) focusById(focusedId, false, quiet);
}

function syncSeg() {
  const seg = app.querySelector<HTMLElement & { value: string }>(".filter-seg");
  if (seg && seg.value !== filter) seg.value = filter;
}

function undoHost(): HTMLElement {
  return el("div", "undo-host");
}

/** 删除、归档与草稿放弃共用的内联撤销条：不弹窗，6 秒后自动消失。 */
function renderUndo() {
  document.body.classList.toggle("has-undo", Boolean(undoAction));
  const host = app.querySelector<HTMLElement>(".undo-host");
  if (!host) return;
  host.replaceChildren();
  if (!undoAction) return;
  const bar = el("div", "undo-bar");
  bar.setAttribute("role", "status");
  bar.setAttribute("aria-live", "polite");
  bar.append(el("span", "undo-text", undoAction.message));
  const btn = el("button", "undo-btn");
  btn.type = "button";
  btn.textContent = undoAction.label;
  btn.addEventListener("click", () => void runUndo());
  bar.append(btn);
  host.append(bar);
}

function showUndoAction(action: UndoAction) {
  if (undoTimer) window.clearTimeout(undoTimer);
  undoAction = action;
  renderUndo();
  undoTimer = window.setTimeout(() => {
    undoTimer = 0;
    undoAction = null;
    renderUndo();
  }, UNDO_MS);
}

function clearUndo() {
  if (undoTimer) window.clearTimeout(undoTimer);
  undoTimer = 0;
  if (!undoAction) return;
  undoAction = null;
  renderUndo();
}

async function runUndo() {
  const action = undoAction;
  if (!action) return;
  clearUndo();
  try {
    await action.run();
  } catch (err) {
    console.warn("[countdown] 撤销失败", err);
    await reload({ keepScroll: true });
  }
}

/** 条目不属于当前分类时切回「所有」，确保恢复后看得见。 */
function ensureVisibleFilter(entry: Entry) {
  if (filter !== "all" && filter !== entry.type) {
    filter = "all";
    saveFilter("all");
    listScroll = 0;
  }
}

function showUndo(entry: Entry) {
  showUndoAction({
    message: t("deleted", { name: entry.name }),
    label: t("undo"),
    run: async () => {
      await saveEntry(entry);
      ensureVisibleFilter(entry);
      await reload({ keepScroll: true });
      toast(t("restored"));
      focusById(entry.id, true);
    },
  });
}

/** 归档后的撤销：先恢复为未归档，置顶名额仍可用时一并恢复置顶。 */
function showArchiveUndo(entry: Entry) {
  showUndoAction({
    message: t("archivedOne", { name: entry.name }),
    label: t("undo"),
    run: async () => {
      const restored: Entry = { ...entry, archived: false };
      const pinnedCount = entries.filter((x) => x.pinned && !x.archived && x.id !== entry.id).length;
      if (restored.pinned && pinnedCount >= 3) restored.pinned = false;
      await saveEntry(restored);
      ensureVisibleFilter(restored);
      await reload({ keepScroll: true });
      toast(t("restored"));
      focusById(entry.id, true);
    },
  });
}

/** 放弃未保存草稿后的恢复：重新打开同一份草稿，保留已填内容。 */
function showDraftUndo(reopen: () => void) {
  showUndoAction({
    message: t("draftDiscarded"),
    label: t("restore"),
    run: () => {
      reopen();
    },
  });
}

/** 分类：NextTodo 原生分段控件，选中标记会滑动，并自动跟随各主题的形状与动效。 */
function filterBar(): HTMLElement {
  const wrap = el("div", "tabs");
  const seg = ntEl("nt-segmented", "filter-seg") as HTMLElement & { value: string };
  const defs = FILTERS;
  for (const value of defs) {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = tabLabel(value, !wideQuery.matches);
    seg.append(opt);
  }
  seg.setAttribute("value", filter);
  seg.addEventListener("change", () => {
    const next = seg.value as Filter;
    if (next === filter) return;
    const dir: "next" | "prev" = defs.indexOf(next) >= defs.indexOf(filter) ? "next" : "prev";
    filter = next;
    saveFilter(next);
    listScroll = 0;
    // 只替换列表，分段控件保持不动，滑动标记与焦点都不丢失
    updateList();
    animateListSwitch(dir);
    setListScroll(0);
  });
  wrap.append(seg);
  const sortBtn = el("button", "sort-btn");
  sortBtn.type = "button";
  sortBtn.setAttribute("aria-haspopup", "menu");
  sortBtn.addEventListener("click", () => void pickSort(sortBtn));
  syncSortButton(sortBtn);
  wrap.append(sortBtn);
  return wrap;
}

function sortLabel(mode: SortMode): string {
  return mode === "custom" ? t("sortCustom") : mode === "timeDesc" ? t("sortTimeDesc") : t("sortTimeAsc");
}

/** 排序按钮：图标 + 当前排序文案（无障碍名称与悬停提示），自定义模式下高亮表示可直接拖动。 */
function syncSortButton(btn?: HTMLElement | null) {
  const target = btn ?? app.querySelector<HTMLElement>(".sort-btn");
  if (!target) return;
  target.replaceChildren(iconEl("arrow-up-down", 18));
  const label = t("sortCurrent", { mode: sortLabel(sortMode) });
  target.setAttribute("aria-label", label);
  target.title = label;
  target.classList.toggle("active", sortMode === "custom");
}

let sortMenuOpen = false;

/** 排序菜单优先使用宿主的原生下拉菜单（nt.ui.choose）；旧宿主没有该接口时退化为点击循环切换。 */
async function pickSort(btn: HTMLElement) {
  if (sortMenuOpen || formOpen || detail) return;
  const prev = sortMode;
  let picked: string | null = null;
  try {
    if (typeof nt.ui?.choose === "function") {
      sortMenuOpen = true;
      picked = await nt.ui.choose(
        SORT_MODES.map((mode) => ({ value: mode, label: sortLabel(mode) })),
        { at: btn, value: prev },
      );
    } else {
      picked = SORT_MODES[(SORT_MODES.indexOf(prev) + 1) % SORT_MODES.length];
    }
  } catch {
    picked = null;
  } finally {
    sortMenuOpen = false;
  }
  if (!picked || picked === sortMode) return;
  if (!(SORT_MODES as string[]).includes(picked)) return;
  setSortMode(picked as SortMode);
}

/** 切换排序方式：首次进入自定义时用当前看到的顺序作为初始自定义顺序，切换瞬间列表不跳位。 */
function setSortMode(mode: SortMode) {
  if (mode === sortMode) return;
  if (drag) cancelDrag();
  if (mode === "custom" && !savedCustomOrder().length) {
    const active = sortedActiveEntries(entries, todayStart(), sortMode, savedCustomOrder()).map((x) => x.entry.id);
    const archived = entries
      .filter((e) => e.archived)
      .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
      .map((e) => e.id);
    saveCustomOrder([...active, ...archived]);
  }
  sortMode = mode;
  saveSort(mode);
  listScroll = 0;
  syncSortButton();
  updateList();
  animateListSwitch("next");
  setListScroll(0);
}

function listHost(): HTMLElement {
  const host = el("div", "list-host");
  host.addEventListener(
    "scroll",
    () => {
      // 表单打开时列表仍在背后，不要覆盖已记录的位置
      if (!detail && !formOpen) listScroll = host.scrollTop;
    },
    { passive: true },
  );
  // 读屏播报区：键盘移动排序时告诉用户当前位置；列表重绘只替换 .list，节点一直保留
  const live = el("p", "sr-only");
  live.setAttribute("role", "status");
  live.setAttribute("aria-live", "polite");
  host.append(list(todayStart()), live);
  return host;
}

function announce(text: string) {
  const live = app.querySelector<HTMLElement>(".list-host .sr-only");
  if (!live) return;
  // 先清空再写入，保证连续移动时读屏也会重复播报
  live.textContent = "";
  window.setTimeout(() => {
    if (live.isConnected) live.textContent = text;
  }, 30);
}

/** 与真实卡片同构的加载骨架：只占位，不给出「没有条目」的结论。 */
function skeletonCard(): HTMLElement {
  const item = el("div", "card-item skeleton-card");
  item.setAttribute("aria-hidden", "true");
  const card = el("div", "card");
  const badge = el("span", "sk-badge");
  const body = el("span", "sk-body");
  body.append(el("span", "sk-line sk-name"), el("span", "sk-line sk-meta"));
  const num = el("span", "sk-num");
  card.append(badge, body, num);
  item.append(card);
  return item;
}

function list(today: Date): HTMLElement {
  // 数据尚未就绪：画与卡片等高的骨架，避免宿主切换进页面时先闪一下空状态文字
  if (!dataReady) {
    const wrap = el("div", "list");
    const group = el("div", "cards skeleton-cards");
    for (let i = 0; i < 3; i++) group.append(skeletonCard());
    wrap.append(group);
    return wrap;
  }
  const wrap = el("div", "list");
  if (firstListPaint) {
    firstListPaint = false;
    wrap.classList.add("list-appear");
    wrap.addEventListener("animationend", () => wrap.classList.remove("list-appear"), { once: true });
  }
  const shown = visibleEntries(today);
  if (!shown.length) {
    const emptyWrap = el("div", "empty-wrap");
    const empty = ntEl("nt-empty", "empty");
    empty.setAttribute("icon", "calendar");
    empty.append(el("span", undefined, t(`empty${cap(filter)}`)));
    // 「所有」没有新建按钮，补一行副文案；具体分类直接给新建按钮
    if (filter === "all") {
      const sub = el("span", undefined, t("emptyAllSub"));
      sub.slot = "sub";
      empty.append(sub);
    }
    emptyWrap.append(empty);
    if (filter !== "all") {
      const type: EntryType = filter;
      const create = ntEl("nt-button", "empty-cta");
      create.textContent = t(`create${cap(type)}`);
      create.addEventListener("click", () => openForm(null, type));
      emptyWrap.append(create);
    }
    wrap.append(emptyWrap);
    return wrap;
  }
  const group = el("div", "cards");
  for (const { entry, display } of shown) group.append(card(entry, display, today));
  wrap.append(group);
  wrap.append(el("p", "group-note longpress-hint", t(sortMode === "custom" ? "dragHint" : "longPressHint")));
  return wrap;
}

function card(entry: Entry, d: Display, today: Date): HTMLElement {
  const pinned = entry.pinned && !entry.archived;
  const item = el("article", `card card-${entry.type}${pinned ? " pinned" : ""}`);
  item.dataset.id = entry.id;
  item.dataset.name = entry.name;
  item.dataset.color = normalizeColor(entry.color, entry.type);
  item.dataset.tone = d.captionKey === "accumulated" || d.captionKey === "elapsed" ? "muted" : "accent";
  item.setAttribute("role", "button");
  item.setAttribute("tabindex", "0");

  const iconName = normalizeIcon(entry.icon, entry.type);
  const shape = normalizeShape(entry.shape);
  const age = ageOf(entry, today);
  const metaText = age !== null ? t("yearsOld", { n: age }) : "";
  // 重复的倒数日在卡面上标出周期与下一次日期，避免看起来像普通倒数日；
  // 当天即本次发生日时只显示周期，避免出现「就是今天」旁再写「下次 今天」
  const repeatMeta = entry.type === "countdown" && effectiveRepeat(entry) !== "none"
    ? d.captionKey === "today"
      ? repeatLabel(entry.repeat, entry.type)
      : `${repeatLabel(entry.repeat, entry.type)} · ${t("nextOn", { date: formatCardDate(d.target, today) })}`
    : "";
  // 语义说明：周年 / 距几周年 / 生日周岁 / 剩余 / 已过；今天留空不重复大数字
  const captionText = d.captionKey === "years"
    ? t("years", { n: d.captionArg ?? 0 })
    : d.captionKey === "toYears"
      ? t("toYears", { n: d.captionArg ?? 0 })
      : d.captionKey === "today" ? "" : t(`label${cap(d.captionKey)}`);
  const valueText = d.number
    ? `${d.number}${lang() === "zh" ? "" : " "}${dayUnit(d.number)}`
    : t("today");
  const sep = lang() === "zh" ? "，" : ", ";

  if (pinned) {
    // 柔光珐琅：整卡渐变 + 磨砂玻璃图标 + 同款图标水印；左栏上下为图标与日期，右栏两行为名称与「天数 + 说明」
    const wm = el("div", "wm");
    wm.setAttribute("aria-hidden", "true");
    wm.append(iconEl(iconName, 132));
    item.append(wm);

    const glass = el("div", "glass-ico");
    if (shape === "rounded") glass.classList.add("sq");
    glass.setAttribute("aria-hidden", "true");
    glass.append(iconEl(iconName, 30));
    item.append(glass);

    const dateText = entryDateLabel(entry);
    item.append(el("div", "card-date", dateText));

    const right = el("div", "right");
    const nameRow = el("div", "name-row");
    nameRow.append(el("span", "name", entry.name));
    // 置顶生日 / 纪念日：把「N 周岁 / N 周年」做成金属徽章紧跟在名字后面
    const useBadge = savedUseBadge();
    const badgeYears = entry.type === "birthday" ? age : anniversaryYearsOf(entry, today);
    if (useBadge && badgeYears !== null) {
      const tone = normalizeBadge(entry.badge);
      const badge = el("span", `age-badge age-badge-${tone}`);
      stampBadge(badge, tone);
      const unit = t(entry.type === "birthday" ? "ageUnit" : "anniversaryUnit");
      badge.append(el("b", undefined, String(badgeYears)), document.createTextNode(unit));
      nameRow.append(badge);
    }
    // 星座徽章：生日专属，跟随徽章总开关；关闭时不显示
    let zodiacText = "";
    if (useBadge) {
      const pill = zodiacPill(entry);
      if (pill) {
        zodiacText = pill.textContent ?? "";
        nameRow.append(pill);
      }
    }
    right.append(nameRow);
    const figure = el("div", "figure");
    if (d.number) {
      figure.append(el("span", "num", d.number), el("span", "unit", dayUnit(d.number)));
    } else {
      figure.append(el("span", "num num-today", t("today")));
    }
    // 说明与天数合并到同一行；生日用周岁、重复倒数日用周期与下次日期；
    // 当天且重复的倒数日用括号补充周期（如「就是今天（每周）」），避免「就是今天 · 每周」的拗口语序
    const todayRepeat = entry.type === "countdown" && d.captionKey === "today" && effectiveRepeat(entry) !== "none";
    // 关闭徽章后恢复旧版文字展示：置顶生日说明行显示「距生日 · N 周岁」
    const legacyBirthday = !useBadge && entry.type === "birthday" && age !== null ? t("yearsOld", { n: age }) : "";
    const noteText = todayRepeat
      ? t("repeatTodayNote", { repeat: repeatLabel(entry.repeat, entry.type) })
      : repeatMeta || [captionText, legacyBirthday].filter(Boolean).join(" · ");
    if (noteText) figure.append(el("span", "note" + (todayRepeat ? " note-plain" : ""), noteText));
    right.append(figure);
    item.append(right);

    item.setAttribute(
      "aria-label",
      [t("pinned"), entry.name, zodiacText, dateText, metaText, valueText, repeatMeta, captionText].filter(Boolean).join(sep),
    );
  } else {
    const badge = el("div", "icon-badge");
    badge.dataset.shape = shape;
    badge.setAttribute("aria-hidden", "true");
    badge.append(iconEl(iconName, 22));
    item.append(badge);

    const info = el("div", "info");
    const nameRow = el("div", "name-row");
    nameRow.append(el("span", "name", entry.name));
    info.append(nameRow);
    const sideMeta = metaText || repeatMeta;
    if (sideMeta) info.append(el("div", "meta", sideMeta));
    item.append(info);

    const count = el("div", "count");
    if (d.number) {
      count.append(el("span", "num", d.number), el("span", "unit", dayUnit(d.number)));
    } else {
      count.append(el("span", "num num-today", t("today")));
    }
    if (captionText) count.append(el("div", "caption", captionText));
    item.append(count);

    item.setAttribute("aria-label", [entry.name, sideMeta, valueText, captionText].filter(Boolean).join(sep));
  }

  // 桌面端悬停时显示的「更多」按钮，与长按 / 右键共用同一操作菜单；
  // 作为卡片的兄弟节点放在包裹层里，避免按钮嵌套在 role="button" 的卡片内部
  const more = el("button", "card-more");
  more.type = "button";
  more.setAttribute("aria-label", t("actionsFor", { name: entry.name }));
  more.append(iconEl("more-horizontal", 18));
  more.addEventListener("pointerdown", (ev) => ev.stopPropagation());
  more.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    void showActions(item, entry, anchorFromRect(more.getBoundingClientRect(), "end"));
  });

  // 长按唤出菜单；短按（点击）打开详情。以时间戳抑制长按后的合成点击，避免状态残留。
  let timer = 0;
  let startX = 0;
  let startY = 0;
  let longPressAt = 0;
  let longPressed = false;
  let lastPointerType = "mouse";
  const release = (force = false) => {
    if (timer) window.clearTimeout(timer);
    timer = 0;
    // 长按菜单已弹出时保持按下态，等菜单关闭后再由 showActions 清理
    if (force || !longPressed) item.classList.remove("pressing");
  };
  item.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    lastPointerType = ev.pointerType;
    startX = ev.clientX;
    startY = ev.clientY;
    longPressed = false;
    release(true);
    item.classList.add("pressing");
    timer = window.setTimeout(() => {
      timer = 0;
      longPressed = true;
      longPressAt = Date.now();
      try {
        void nt.device?.vibrate?.(10)?.catch?.(() => {});
      } catch {}
      // 保持按下态直到菜单交互结束，避免菜单弹出瞬间背景闪变；菜单在按下的位置附近展开
      void showActions(item, entry, anchorAtPoint(startX, startY));
    }, 500);
  });
  item.addEventListener("pointermove", (ev) => {
    if (Math.abs(ev.clientX - startX) > 10 || Math.abs(ev.clientY - startY) > 10) release();
  });
  item.addEventListener("pointerup", () => release());
  item.addEventListener("pointercancel", () => release());
  item.addEventListener("pointerleave", () => release());
  item.addEventListener("click", () => {
    // 长按菜单打开期间的合成点击不打开详情（手指长时间按住后松开可能晚于 700ms）
    if (closeActions || Date.now() - longPressAt < 700) return;
    openDetail(entry);
  });
  item.addEventListener("contextmenu", (ev) => {
    ev.preventDefault();
    // 桌面右键直接唤出菜单；触屏交给长按计时器，避免双弹
    if (lastPointerType === "mouse") {
      release(true);
      longPressAt = Date.now();
      void showActions(item, entry, anchorAtPoint(ev.clientX, ev.clientY));
    }
  });
  item.addEventListener("keydown", (ev) => {
    if (ev.key === "ContextMenu" || (ev.shiftKey && ev.key === "F10")) {
      // 键盘呼出与长按 / 右键相同的操作菜单，方便只用键盘的用户
      ev.preventDefault();
      release(true);
      longPressAt = Date.now();
      void showActions(item, entry, anchorFromRect(item.getBoundingClientRect(), "start"));
      return;
    }
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      openDetail(entry);
    }
  });

  const wrap = el("div", "card-item" + (pinned ? " pinned-item" : ""));
  if (pinned) wrap.dataset.color = normalizeColor(entry.color, entry.type);
  wrap.append(item, more);
  if (sortMode === "custom") {
    // 自定义排序：右侧常驻拖动手柄（桌面端取代悬停「更多」，长按 / 右键菜单仍可用）
    const handle = el("button", "drag-handle");
    handle.type = "button";
    handle.setAttribute("aria-label", t("dragHandleFor", { name: entry.name }));
    handle.setAttribute("aria-keyshortcuts", "ArrowUp ArrowDown");
    handle.append(iconEl("grip-vertical", 18));
    attachDrag(handle, wrap);
    wrap.append(handle);
  }
  return wrap;
}

/** ---------- 自定义排序：拖动右侧手柄调整顺序 ---------- */
interface DragState {
  item: HTMLElement;
  handle: HTMLElement;
  pointerId: number;
  lastY: number;
  changed: boolean;
  raf: number;
  host: HTMLElement | null;
  pinned: boolean;
  /** 拖拽期间挂在 window 上的移动 / 松手监听（换位会移动 DOM，指针捕获会丢失，所以不放手柄上）。 */
  cleanup: () => void;
}
let drag: DragState | null = null;

/** 同组卡片（置顶 / 非置顶各一组）：拖动只在组内换位，置顶与非置顶不会混排。 */
function groupItems(item: HTMLElement, pinned: boolean): HTMLElement[] {
  const cards = item.parentElement;
  if (!cards) return [];
  return Array.from(cards.children).filter(
    (node): node is HTMLElement =>
      node instanceof HTMLElement && node.classList.contains("card-item") && node.classList.contains("pinned-item") === pinned,
  );
}

/** 换位时用 FLIP 位移动画让其余卡片平滑让位，拖动项不瞬移。 */
function moveWithFlip(item: HTMLElement, pinned: boolean, move: () => void) {
  const before = groupItems(item, pinned).map((node) => [node, node.getBoundingClientRect().top] as const);
  move();
  for (const [node, top] of before) {
    if (!node.isConnected) continue;
    const dy = top - node.getBoundingClientRect().top;
    if (Math.abs(dy) > 0.5 && typeof node.animate === "function") {
      node.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], {
        duration: 180,
        easing: "cubic-bezier(0.2, 0.9, 0.25, 1)",
      });
    }
  }
}

/** 指针经过相邻卡片中线时交换位置；到达组首 / 组尾即停住，不会越到另一组。 */
function reorderAt(y: number) {
  const d = drag;
  if (!d) return;
  const others = groupItems(d.item, d.pinned).filter((node) => node !== d.item);
  for (const other of others) {
    if (!other.isConnected) continue;
    const rect = other.getBoundingClientRect();
    const mid = rect.top + rect.height / 2;
    const follows = Boolean(d.item.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (follows && y > mid) {
      moveWithFlip(d.item, d.pinned, () => other.after(d.item));
      d.changed = true;
      break;
    }
    if (!follows && y < mid) {
      moveWithFlip(d.item, d.pinned, () => other.before(d.item));
      d.changed = true;
      break;
    }
  }
}

/** 拖到列表上下边缘附近时自动滚动列表，长列表也能拖到屏幕外。 */
function dragFrame() {
  const d = drag;
  if (!d) return;
  if (!d.item.isConnected) {
    cancelDrag();
    return;
  }
  const host = d.host;
  if (host) {
    const rect = host.getBoundingClientRect();
    const edge = 56;
    let dy = 0;
    if (d.lastY < rect.top + edge) dy = -Math.min(16, Math.ceil((rect.top + edge - d.lastY) / 4));
    else if (d.lastY > rect.bottom - edge) dy = Math.min(16, Math.ceil((d.lastY - (rect.bottom - edge)) / 4));
    if (dy) {
      const before = host.scrollTop;
      host.scrollTop = before + dy;
      if (host.scrollTop !== before) reorderAt(d.lastY);
    }
  }
  d.raf = requestAnimationFrame(dragFrame);
}

/** 把当前 DOM 顺序合回完整的自定义顺序并保存（被筛选隐藏的条目保持原位）。 */
function commitCustomOrder() {
  const cards = app.querySelector<HTMLElement>(".list .cards");
  if (!cards) return;
  const visible = Array.from(cards.querySelectorAll<HTMLElement>(".card-item > .card"))
    .map((card) => card.dataset.id)
    .filter((id): id is string => Boolean(id));
  saveCustomOrder(mergeCustomOrder(effectiveCustomOrder(entries, savedCustomOrder()), visible));
}

function finishDragVisual(d: DragState) {
  cancelAnimationFrame(d.raf);
  d.cleanup();
  d.item.classList.remove("dragging");
  d.item.closest(".list")?.classList.remove("is-sorting");
}

function endDrag(commit: boolean) {
  const d = drag;
  if (!d) return;
  drag = null;
  finishDragVisual(d);
  if (!commit) return;
  commitCustomOrder();
  announce(t("movedTo", { n: groupItems(d.item, d.pinned).indexOf(d.item) + 1 }));
}

function cancelDrag() {
  const d = drag;
  if (!d) return;
  drag = null;
  finishDragVisual(d);
}

function attachDrag(handle: HTMLButtonElement, item: HTMLElement) {
  handle.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    if (drag) return;
    ev.preventDefault();
    ev.stopPropagation();
    item.classList.remove("pressing");
    // 换位时被拖动节点会在 DOM 中移动，浏览器随即释放指针捕获；
    // 因此监听挂在 window 捕获阶段，手指 / 鼠标移出卡片、节点换位后依然持续收到事件
    const onMove = (e: PointerEvent) => {
      const d = drag;
      if (!d || e.pointerId !== d.pointerId) return;
      e.preventDefault();
      d.lastY = e.clientY;
      reorderAt(e.clientY);
    };
    const onUp = (e: PointerEvent) => {
      const d = drag;
      if (!d || e.pointerId !== d.pointerId) return;
      endDrag(d.changed);
    };
    const onCancel = (e: PointerEvent) => {
      const d = drag;
      if (!d || e.pointerId !== d.pointerId) return;
      endDrag(false);
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onCancel, true);
    };
    window.addEventListener("pointermove", onMove, { capture: true, passive: false });
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onCancel, true);
    drag = {
      item,
      handle,
      pointerId: ev.pointerId,
      lastY: ev.clientY,
      changed: false,
      raf: 0,
      host: item.closest<HTMLElement>(".list-host"),
      pinned: item.classList.contains("pinned-item"),
      cleanup,
    };
    item.classList.add("dragging");
    item.closest(".list")?.classList.add("is-sorting");
    drag.raf = requestAnimationFrame(dragFrame);
    try {
      void nt.device?.vibrate?.(8)?.catch?.(() => {});
    } catch {}
  });
  // 键盘排序：焦点在手柄上按 ↑ ↓ 在同组内移动一位，并保存自定义顺序
  handle.addEventListener("keydown", (ev) => {
    if (ev.key !== "ArrowUp" && ev.key !== "ArrowDown") return;
    ev.preventDefault();
    ev.stopPropagation();
    const pinned = item.classList.contains("pinned-item");
    const siblings = groupItems(item, pinned);
    const index = siblings.indexOf(item);
    const target = siblings[ev.key === "ArrowUp" ? index - 1 : index + 1];
    if (!target) return;
    moveWithFlip(item, pinned, () => {
      if (ev.key === "ArrowUp") target.before(item);
      else target.after(item);
    });
    commitCustomOrder();
    announce(t("movedTo", { n: groupItems(item, pinned).indexOf(item) + 1 }));
    handle.focus({ preventScroll: true });
  });
  handle.addEventListener("click", (ev) => ev.stopPropagation());
}

function fab(): HTMLElement {
  const wrap = el("div", "fab-wrap");
  const menu = el("div", "fab-menu");
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", t("add"));

  const types: EntryType[] = ["anniversary", "countdown", "birthday"];
  for (const type of types) {
    const opt = el("button", `fab-option opt-${type}`);
    opt.type = "button";
    opt.setAttribute("role", "menuitem");
    const circle = el("span", `fab-circle circle-${type}`);
    circle.setAttribute("aria-hidden", "true");
    circle.append(iconEl(defaultIcon(type), 18));
    opt.append(circle, el("span", "fab-label", t(`type${cap(type)}`)));
    opt.addEventListener("click", () => {
      closeFab(wrap);
      openForm(null, type);
    });
    menu.append(opt);
  }

  const main = el("button", "fab-main");
  main.type = "button";
  main.setAttribute("aria-label", t("add"));
  main.setAttribute("aria-haspopup", "menu");
  main.setAttribute("aria-expanded", "false");
  const plus = iconEl("plus", 22);
  plus.classList.add("fab-icon");
  main.append(plus, el("span", "fab-text", t("add")));
  main.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = wrap.classList.toggle("open");
    main.setAttribute("aria-expanded", String(open));
    // 键盘触发才把焦点移入菜单；触摸/鼠标保留在原按钮上，避免出现多余聚焦环
    if (open && e.detail === 0) {
      wrap.querySelector<HTMLElement>(".fab-option")?.focus({ preventScroll: true });
    }
  });
  wrap.append(menu, main);
  wrap.addEventListener("click", (e) => e.stopPropagation());
  return wrap;
}

function closeFab(wrap: HTMLElement) {
  wrap.classList.remove("open");
  wrap.querySelector(".fab-main")?.setAttribute("aria-expanded", "false");
}

// 全局只注册一次：点击空白处收起悬浮菜单；Esc 关闭最上层
document.addEventListener(
  "click",
  (ev) => {
    const open = app.querySelector<HTMLElement>(".fab-wrap.open");
    if (!open) return;
    if (open.contains(ev.target as Node)) return;
    // 菜单展开时，第一次点空白处只收起菜单，不穿透触发底层卡片或分类切换
    ev.preventDefault();
    ev.stopPropagation();
    closeFab(open);
  },
  true,
);
document.addEventListener("keydown", (ev) => {
  if (ev.key !== "Escape" || formOpen) return;
  if (drag) {
    ev.preventDefault();
    cancelDrag();
    updateList();
    return;
  }
  if (closeActions) closeActions();
  else if (detail) closeDetail();
  else {
    const open = app.querySelector<HTMLElement>(".fab-wrap.open");
    if (open) {
      closeFab(open);
      open.querySelector<HTMLElement>(".fab-main")?.focus({ preventScroll: true });
    }
  }
});

// 手机返回手势 / 浏览器返回：先关闭最上层浮层，而不是退出插件宿主页面。
// 使用界面按钮关闭时 dropOverlayEntry 已退掉对应历史记录，这里通过 droppingHistory 跳过。
window.addEventListener("popstate", () => {
  if (droppingHistory) {
    droppingHistory = false;
    return;
  }
  // 旧宿主的下层回退：与宿主 onBack 走同一个逐层关闭入口（菜单 → 表单 → 详情）
  handleOverlayBack();
});

function focusById(id: string | null, reveal = false, quiet = false) {
  let target: HTMLElement | null = null;
  if (id) {
    const safe = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id;
    target = app.querySelector<HTMLElement>(`.card[data-id="${safe}"]`);
  }
  const focusTarget = target ?? app.querySelector<HTMLElement>(".fab-main");
  // quiet：保存后仅做程序化定位，不显示焦点框；用户之后主动用键盘聚焦时仍正常显示
  if (quiet && focusTarget) {
    focusTarget.classList.add("quiet-focus");
    focusTarget.addEventListener("blur", () => focusTarget.classList.remove("quiet-focus"), {
      once: true,
    });
  }
  focusTarget?.focus({ preventScroll: true });
  // 新建或改日期后条目排序可能变化，把焦点卡片滚回可视区
  if (reveal && target) target.scrollIntoView({ block: "nearest" });
}

function dismissFab() {
  const open = app.querySelector<HTMLElement>(".fab-wrap.open");
  if (open) closeFab(open);
}

function openDetail(entry: Entry) {
  if (formOpen || detail) return;
  clearUndo();
  dismissFab();
  listScroll = listScrollTop();
  detail = { ...entry };
  detailEnter = true;
  restoreFocusId = entry.id;
  detailToken = pushOverlayEntry(entry.name);
  // 详情从页面顶部开始阅读；关闭时再由 listScroll 恢复列表位置
  void draw();
  app.querySelector<HTMLElement>(".detail-overlay")?.focus({ preventScroll: true });
}

/** 通知点击直达：后台收到点击后写本设备标记，主页在启动后短时间内多查几次，接住后台稍晚写下的标记。 */
let tapOpening = false;
async function checkReminderTap() {
  if (tapOpening || formOpen || detail) return;
  tapOpening = true;
  try {
    const entryId = await takeReminderTap();
    if (!entryId || formOpen || detail) return;
    const found = entries.find((e) => e.id === entryId && !e.archived);
    if (found) openDetail(found);
  } finally {
    tapOpening = false;
  }
}

function scheduleReminderTapChecks() {
  for (const delay of [0, 300, 800, 1500, 2400]) {
    window.setTimeout(() => void checkReminderTap(), delay);
  }
}

function closeDetailInternal() {
  detail = null;
  const id = restoreFocusId;
  restoreFocusId = null;
  void draw({ keepScroll: true });
  focusById(id);
}

function closeDetail() {
  const token = detailToken;
  detailToken = null;
  dropOverlayEntry(token);
  closeDetailInternal();
}

/** 详情页：NextTodo 风格的大号天数 + 原生分组信息行（纯展示 + 返回）。 */
function detailView(): HTMLElement {
  const e = detail!;
  const today = todayStart();
  // 英雄区跟随条目的展示方式：纪念日选择倒计时时显示距下一次周年，与卡片一致
  const d = cardDisplayOf(e, today);

  const page = el("div", "detail-overlay detail-" + e.type);
  page.dataset.color = normalizeColor(e.color, e.type);
  if (detailEnter) {
    page.classList.add("enter");
    detailEnter = false;
  }
  page.setAttribute("role", "dialog");
  page.setAttribute("aria-modal", "true");
  page.setAttribute("aria-label", e.name);
  page.setAttribute("tabindex", "-1");

  // 接口 1.2 起宿主提供原生返回键，这里不再重复绘制自绘返回栏；旧宿主保留兜底
  const hasNativeBack = typeof nt.ui?.onBack === "function";
  if (!hasNativeBack) {
    const bar = el("div", "detail-bar");
    const backBtn = el("button", "detail-bar-btn");
    backBtn.type = "button";
    backBtn.setAttribute("aria-label", t("back"));
    backBtn.append(iconEl("chevron-left", 24));
    backBtn.addEventListener("click", () => closeDetail());
    bar.append(backBtn);
    page.append(bar);
  } else {
    page.classList.add("has-native-back");
  }

  const stage = el("div", "detail-stage");
  const content = el("div", "detail-content");

  // 沉浸式英雄区：整卡渐变 + 玻璃大图标 + 名称徽章 + 超大天数 + 同款水印
  const hero = el("section", "detail-hero-v2");
  const wm = el("div", "detail-hero-wm");
  wm.setAttribute("aria-hidden", "true");
  wm.append(iconEl(normalizeIcon(e.icon, e.type), 160));
  hero.append(wm);

  const heroTop = el("div", "detail-hero-top");
  const avatar = el("div", "detail-hero-avatar");
  if (normalizeShape(e.shape) === "rounded") avatar.classList.add("sq");
  avatar.setAttribute("aria-hidden", "true");
  avatar.append(iconEl(normalizeIcon(e.icon, e.type), 32));
  heroTop.append(avatar);

  const titleWrap = el("div", "detail-hero-title");
  titleWrap.append(el("h1", "detail-hero-name", e.name));
  const age = ageOf(e, today);
  const tagRow = el("div", "detail-hero-tags");
  const typeBadge = el("span", "detail-hero-badge", t(`type${cap(e.type)}`));
  tagRow.append(typeBadge);
  // 生日 / 纪念日：周年徽章放在类型标签右侧，与置顶卡片同一套金属铭牌
  const useBadge = savedUseBadge();
  const badgeYears = e.type === "birthday" ? age : anniversaryYearsOf(e, today);
  if (useBadge && badgeYears !== null) {
    const tone = normalizeBadge(e.badge);
    const yearBadge = el("span", `age-badge age-badge-${tone}`);
    stampBadge(yearBadge, tone);
    const unit = t(e.type === "birthday" ? "ageUnit" : "anniversaryUnit");
    yearBadge.append(el("b", undefined, String(badgeYears)), document.createTextNode(unit));
    tagRow.append(yearBadge);
  }
  // 星座徽章：仅生日展示，跟随徽章总开关
  if (useBadge) {
    const pill = zodiacPill(e);
    if (pill) tagRow.append(pill);
  }
  if (e.archived) tagRow.append(el("span", "detail-hero-badge", t("archived")));
  titleWrap.append(tagRow);
  heroTop.append(titleWrap);
  hero.append(heroTop);

  // 标签：倒计时模式显示「距 N 周年」；周年当天同样按倒计时模式弱化标签，由下方补充行说明
  let heroLabel = "";
  if (d.captionKey === "toYears") heroLabel = t("toYears", { n: d.captionArg ?? 0 });
  else if (d.captionKey === "years") {
    heroLabel = e.type === "anniversary" && e.timing === "down" ? "" : t("labelAccumulated");
  }   else if (d.captionKey === "today") heroLabel = "";
  else heroLabel = t(`label${cap(d.captionKey)}`);
  const fig = el("div", "detail-hero-fig");
  if (heroLabel) fig.append(el("div", "detail-hero-label", heroLabel));
  const figure = el("div", "detail-hero-figure");
  if (d.number) {
    figure.append(el("span", "detail-hero-num", d.number));
    figure.append(el("span", "detail-hero-unit", dayUnit(d.number)));
  } else {
    figure.append(el("span", "detail-hero-today", t("today")));
  }
  fig.append(figure);

  // 周年 / 周岁作为补充信息，与天数层级区分
  const extra: string[] = [];
  if (d.captionKey === "years") extra.push(t("years", { n: d.captionArg ?? 0 }));
  if (age !== null) {
    // 关闭徽章时恢复旧版：周岁以文字显示在补充信息行
    if (!useBadge) extra.push(t("yearsOld", { n: age }));
    const nextAge = nextAgeOf(e, today);
    if (nextAge !== null && nextAge > age) extra.push(t("turning", { n: nextAge }));
  }
  if (extra.length) fig.append(el("div", "detail-hero-extra", extra.join(" · ")));
  hero.append(fig);

  // 操作菜单收进英雄区右上角的玻璃圆钮，省去顶部独立操作栏
  const moreBtn = el("button", "detail-hero-more");
  moreBtn.type = "button";
  moreBtn.setAttribute("aria-label", t("actionsFor", { name: e.name }));
  moreBtn.append(iconEl("more-horizontal", 20));
  moreBtn.addEventListener("click", () => {
    // 详情页底部已有编辑按钮，菜单里去掉重复的「编辑」
    void showActions(moreBtn, e, anchorFromRect(moreBtn.getBoundingClientRect(), "end"), { allowEdit: false });
  });
  hero.append(moreBtn);
  content.append(hero);

  // 信息组：NextTodo 原生分组行，包在浅色卡片里，延续原生样式
  const infoCard = el("div", "detail-info-card");
  const meta = el("div", "fields detail-fields");
  const remainText = (days: number) => (days === 0 ? t("previewToday") : previewText("Until", days));
  const metaRow = (iconName: string, label: string, value: string, sub?: string) => {
    const row = ntEl("nt-row", "detail-row");
    const main = el("span", "field-main");
    const iconWrap = el("span", "field-icon");
    iconWrap.append(iconEl(iconName, 20));
    main.append(iconWrap, el("span", "field-label", label));
    const val = el("span", sub ? "field-value field-stack" : "field-value");
    val.slot = "end";
    const mainText = el("span", "field-value-main", value);
    val.append(mainText);
    if (sub) val.append(el("span", "field-sub", sub));
    row.append(main, val);
    return row;
  };
  // 农历条目：只在原本展示公历日期的位置替换成农历日期，不额外叠加说明
  const lunar = isLunarEntry(e) && e.lunar ? e.lunar : null;
  const yearless = isYearlessBirthday(e);
  const baseDate = yearless ? d.target : parseDate(e.date);
  const baseLunar = lunar ? solarToLunar(baseDate) : null;
  const lunarMain = lunar ? lunarLabelWithYear(lunar, baseLunar?.year ?? baseDate.getFullYear()) : "";
  const lunarOfDate = (date: Date) => {
    const l = solarToLunar(date);
    return l ? lunarLabelWithYear({ month: l.month, day: l.day, leap: l.leap }, l.year) : "";
  };
  const dateText = (date: Date) => (lunar ? lunarOfDate(date) || formatFormDate(date) : formatFormDate(date));
  if (e.type === "anniversary") {
    meta.append(metaRow("calendar", t("startDate"), lunar ? lunarMain : formatFormDate(baseDate)));
    // 只有每年重复的纪念日才计算下一次周年；起始日还没到时与起始日相同，不再重复列一行
    if (effectiveRepeat(e) === "yearly") {
      if (e.timing === "down") {
        // 倒计时模式的主视觉已经展示距下一次周年，这里改为展示累计天数
        const accumulated = diffDays(baseDate, today);
        if (accumulated >= 0) {
          meta.append(metaRow("hourglass", t("labelAccumulated"), `${accumulated} ${dayUnit(accumulated)}`));
        }
      } else {
        const next = nextAnniversaryOf(e, today);
        if (next && next.years > 0) {
          meta.append(metaRow("hourglass", t("nextAnniversary", { n: next.years }), remainText(next.days)));
        }
      }
    }
    meta.append(metaRow("refresh-cw", t("repeat"), lunar ? t("repeatYearlyLunar") : repeatLabel(e.repeat, e.type)));
  } else if (e.type === "countdown") {
    if (effectiveRepeat(e) !== "none") {
      meta.append(metaRow("calendar", t("nextOccurrence"), formatFormDate(d.target), remainText(diffDays(today, d.target))));
    } else {
      meta.append(metaRow("calendar", t("targetDate"), formatFormDate(parseDate(e.date))));
    }
    meta.append(metaRow("refresh-cw", t("repeat"), repeatLabel(e.repeat, e.type)));
  } else {
    meta.append(
      metaRow("calendar", t("nextBirthday"), dateText(d.target), remainText(diffDays(today, d.target))),
    );
    meta.append(metaRow("gift", t(yearless ? "typeBirthday" : "birthDate"), yearless ? entryDateLabel(e) : lunar ? lunarMain : formatFormDate(baseDate)));
  }
  infoCard.append(meta);
  content.append(infoCard);

  // 备注：可选的多行文字，放在信息行下方的独立卡片
  if (e.note) {
    const noteCard = el("section", "detail-note-card");
    const noteHead = el("div", "detail-note-head");
    noteHead.append(iconEl("book-open", 16), el("span", undefined, t("note")));
    noteCard.append(noteHead, el("p", "detail-note-text", e.note));
    content.append(noteCard);
  }

  // 详情底部操作区：直接进入编辑，编辑保存后仍回到详情页
  const actions = el("div", "detail-actions");
  const editBtn = el("button", "detail-edit-btn");
  editBtn.type = "button";
  editBtn.append(iconEl("pencil", 18), el("span", undefined, t("edit")));
  editBtn.addEventListener("click", () => openForm(e));
  actions.append(editBtn);

  stage.append(content, actions);
  page.append(stage);

  stage.addEventListener("click", (ev) => {
    if (ev.target === stage) closeDetail();
  });
  page.addEventListener("click", (ev) => {
    if (ev.target === page) closeDetail();
  });
  return page;
}

/** 当前打开的操作菜单；供 Esc 与返回手势关闭。 */
let closeActions: (() => void) | null = null;

interface ActionOption {
  value: string;
  label: string;
  danger?: boolean;
  disabled?: boolean;
}

interface MenuResult {
  value: string | null;
  token: string | null;
}

/**
 * 操作菜单的锚点（视口坐标）：
 * x 为横向参考点，align 决定菜单左边还是右边对齐参考点；
 * 默认在 below 下方展开，放不下时翻到 above 上方。
 */
interface MenuAnchor {
  x: number;
  align: "start" | "end";
  below: number;
  above: number;
}

/** 指针位置（长按 / 右键）作为锚点：菜单跟随手指或光标，而不是整张卡片。 */
function anchorAtPoint(x: number, y: number): MenuAnchor {
  return { x, align: "start", below: y, above: y };
}

/** 元素（桌面「更多」按钮 / 键盘焦点卡片）作为锚点。 */
function anchorFromRect(rect: DOMRect, align: "start" | "end"): MenuAnchor {
  return { x: align === "end" ? rect.right : rect.left, align, below: rect.bottom, above: rect.top };
}

/**
 * 长按 / 右键操作菜单：插件自绘的浮层菜单。
 * 宿主的 nt.ui.choose 只能显示统一样式的文字项，无法把「删除」标成错误色，
 * 所以这里自己做菜单，其余样式（底色、圆角、投影、按压层）仍跟随主题变量。
 */
function openActionMenu(at: Element, options: ActionOption[], anchor?: MenuAnchor): Promise<MenuResult> {
  return new Promise((resolve) => {
    if (closeActions) {
      resolve({ value: null, token: null });
      return;
    }
    // 宿主支持 onBack 时，详情页上的菜单不再压入额外层级：宿主顶栏返回按钮显示的是上一层标题，
    // 多压一层会把文字从插件名变成条目名；返回键由详情层回调先关菜单再补回详情层。
    // 列表页菜单保持无标题层级（沿用页面标题，顶栏文字不变），旧宿主仍用 history 兜底。
    const token = detail && typeof nt.ui?.onBack === "function" ? null : pushOverlayEntry();
    let closed = false;

    const overlay = el("div", "action-overlay");
    const menu = el("div", "action-menu");
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", t("actions"));
    menu.tabIndex = -1;

    const buttons: HTMLButtonElement[] = [];
    for (const opt of options) {
      if (opt.danger) menu.append(el("div", "action-sep"));
      const btn = el("button", "action-item" + (opt.danger ? " action-danger" : ""));
      btn.type = "button";
      btn.setAttribute("role", "menuitem");
      btn.textContent = opt.label;
      btn.dataset.action = opt.value;
      if (opt.disabled) {
        btn.disabled = true;
        btn.setAttribute("aria-disabled", "true");
      }
      // 「编辑」接下来会打开表单浮层：保留已压入的历史记录，由表单关闭时统一退掉
      btn.addEventListener("click", () => {
        if (opt.disabled) return;
        finish(opt.value, opt.value === "edit");
      });
      buttons.push(btn);
      menu.append(btn);
    }
    overlay.append(menu);
    document.body.append(overlay);
    // 菜单打开期间让背后的页面不可聚焦 / 不可被读屏访问，关闭时恢复
    const wasAppInert = app.inert;
    app.inert = true;

    // 在触发位置附近展开（长按 / 右键跟随指针，桌面「更多」按钮右对齐到按钮），
    // 下方放不下就翻到上方，并夹在视口内；窗口尺寸变化（如横竖屏切换）时重新夹紧
    const margin = 8;
    const gap = 6;
    const a = anchor ?? anchorFromRect(at.getBoundingClientRect(), "start");
    const position = () => {
      const menuW = menu.offsetWidth;
      const menuH = menu.offsetHeight;
      const maxLeft = Math.max(margin, window.innerWidth - menuW - margin);
      let left = a.align === "end" ? a.x - menuW : a.x;
      left = Math.min(Math.max(margin, left), maxLeft);
      let top = a.below + gap;
      let placedBelow = true;
      if (top + menuH > window.innerHeight - margin) {
        top = a.above - gap - menuH;
        placedBelow = false;
      }
      top = Math.min(Math.max(margin, top), Math.max(margin, window.innerHeight - menuH - margin));
      menu.style.left = `${Math.round(left)}px`;
      menu.style.top = `${Math.round(top)}px`;
      // 缩放动画从靠近锚点的一侧展开
      menu.style.transformOrigin = `${a.align === "end" ? "right" : "left"} ${placedBelow ? "top" : "bottom"}`;
    };
    position();
    window.addEventListener("resize", position);

    // 焦点先落在菜单本身（不出现触摸时的聚焦环），方向键再在可用项间移动
    const enabled = buttons.filter((b) => !b.disabled);
    const onMenuKey = (ev: KeyboardEvent) => {
      if (!enabled.length) return;
      if (ev.key === "Home" || ev.key === "End") {
        ev.preventDefault();
        enabled[ev.key === "Home" ? 0 : enabled.length - 1].focus({ preventScroll: true });
        return;
      }
      if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
      ev.preventDefault();
      const i = enabled.indexOf(document.activeElement as HTMLButtonElement);
      const next = ev.key === "ArrowDown" ? (i < 0 ? 0 : (i + 1) % enabled.length) : i <= 0 ? enabled.length - 1 : i - 1;
      enabled[next].focus({ preventScroll: true });
    };
    menu.addEventListener("keydown", onMenuKey);
    menu.focus({ preventScroll: true });

    overlay.addEventListener("click", (ev) => {
      if (ev.target === overlay) finish(null);
    });
    overlay.addEventListener("pointerdown", (ev) => {
      if (ev.target === overlay) ev.preventDefault();
    });

    function finish(value: string | null, keepHistory = false) {
      if (closed) return;
      closed = true;
      closeActions = null;
      menu.removeEventListener("keydown", onMenuKey);
      window.removeEventListener("resize", position);
      overlay.remove();
      app.inert = wasAppInert;
      if (!keepHistory) dropOverlayEntry(token);
      resolve({ value, token: keepHistory ? token : null });
    }
    // 由 Esc 或返回手势关闭时：返回手势已把历史退掉，dropOverlayEntry 会识别并跳过重复 back
    closeActions = () => finish(null);
  });
}

/** 长按 / 右键 / 悬停更多按钮的操作菜单：编辑 / 置顶（最多 3 个）/ 归档 / 删除。无确认弹窗，操作即时生效。 */
async function showActions(at: Element, entry: Entry, anchor?: MenuAnchor, opts: { allowEdit?: boolean } = {}) {
  const pinnedCount = entries.filter((x) => x.pinned && !x.archived).length;
  const options: ActionOption[] = [];
  if (opts.allowEdit !== false) options.push({ value: "edit", label: t("edit") });
  if (entry.pinned) options.push({ value: "unpin", label: t("unpin") });
  else if (pinnedCount >= 3) options.push({ value: "pin", label: t("pinLimit"), disabled: true });
  else options.push({ value: "pin", label: t("pin") });
  options.push({ value: "archive", label: t("archive") });
  options.push({ value: "delete", label: t("delete"), danger: true });
  try {
    const res = await openActionMenu(at, options, anchor);
    const value = res.value;
    if (!value) return;
    const current = entries.find((x) => x.id === entry.id);
    if (value === "pin" || value === "unpin") {
      if (!current) {
        await reload({ keepScroll: true });
        return;
      }
      // 置顶上限 3 个：菜单已禁用该操作，这里再兜底一次避免并发数据变化越界
      if (value === "pin" && entries.filter((x) => x.pinned && !x.archived).length >= 3) {
        await reload({ keepScroll: true });
        return;
      }
      const next: Entry = { ...current, pinned: value === "pin" };
      await saveEntry(next);
      await reload({ keepScroll: true });
      toast(value === "pin" ? t("pinned") : t("unpinned"));
      // 详情页重绘后焦点会落回 body：还回详情浮层，保持键盘/读屏不中断
      if (detail?.id === entry.id) {
        app.querySelector<HTMLElement>(".detail-overlay")?.focus({ preventScroll: true });
      } else {
        focusById(entry.id);
      }
    } else if (value === "archive") {
      if (!current) {
        await reload({ keepScroll: true });
        return;
      }
      // 归档时同时取消置顶，归档项不占用 3 个置顶名额；归档后从主页列表收起，到设置页管理
      const next: Entry = { ...current, archived: true, pinned: false };
      await saveEntry(next);
      // 同步内存并重绘，避免关闭详情时用旧数据闪出刚归档的卡片；reload 仅作存储兜底
      entries = entries.map((e) => (e.id === entry.id ? next : e));
      showArchiveUndo(current);
      if (detail?.id === entry.id) closeDetail();
      await reload({ keepScroll: true });
      focusById(entry.id);
    } else if (value === "edit") {
      if (current) openForm(current, undefined, res.token);
      else {
        dropOverlayEntry(res.token);
        await reload({ keepScroll: true });
      }
    } else if (value === "delete") {
      const ok = await confirmDialog(t("deleteConfirm", { name: entry.name }));
      if (!ok) return;
      await removeEntry(entry.id);
      // 同步内存并重绘，避免关闭详情时用旧数据闪出刚删除的卡片；reload 仅作存储兜底
      entries = entries.filter((e) => e.id !== entry.id);
      showUndo(entry);
      if (detail?.id === entry.id) closeDetail();
      await reload({ keepScroll: true });
      focusById(entry.id);
    }
  } catch (err) {
    // 写入失败（存储偶发不可用等）：重新读取真实数据，避免界面与存储不一致
    console.warn("[countdown] 操作失败", err);
    await reload({ keepScroll: true });
  } finally {
    at.classList.remove("pressing");
    // 菜单关闭后焦点可能落回 body：还给对应卡片（已删除时回到新建按钮）；表单/详情打开时不抢焦点
    if (!formOpen && !detail && (!document.activeElement || document.activeElement === document.body)) {
      focusById(entry.id);
    }
  }
}

/** 打开全窗宿主对话框；保存后刷新列表并定位条目。 */
async function openForm(
  entry: Entry | null,
  presetType?: EntryType,
  adoptToken: string | null = null,
  restore?: { initial: Entry; draft: Entry },
) {
  dropOverlayEntry(adoptToken);
  if (formOpen) return;
  clearUndo();
  dismissFab();
  // 从详情进入编辑时保留详情的滚动与背后画面，保存或取消后回到详情
  if (!detail) listScroll = listScrollTop();
  const type = entry?.type ?? restore?.initial.type ?? presetType ?? "anniversary";
  const initial = restore?.initial ?? entry ?? { ...newEntry(type, nextOrder()), shape: savedShape() };
  formOpen = true;
  app.inert = true;
  let saved: Entry | null = null;
  let discarded: Entry | null = null;
  try {
    const result = await runFormDialog(t(entry ? `edit${cap(type)}` : `create${cap(type)}`), initial, !entry, restore?.draft);
    saved = result.saved;
    discarded = result.discarded;
    if (result.openFailed) toast(t("formOpenFailed"));
  } finally {
    formOpen = false;
    app.inert = false;
  }

  const hadDeferred = syncDeferred;
  syncDeferred = false;
  if (saved) toast(t("savedToast"));
  if (discarded) {
    const draft = discarded;
    showDraftUndo(() => void openForm(entry, presetType, null, { initial, draft }));
  }
  if (detail) {
    if (saved || hadDeferred) await reload({ keepScroll: true });
    app.querySelector<HTMLElement>(".detail-overlay")?.focus({ preventScroll: true });
  } else if (saved) {
    if (!entry && filter !== "all" && filter !== saved.type) {
      filter = "all";
      saveFilter("all");
      listScroll = 0;
    }
    await reload({ keepScroll: true });
    focusById(saved.id, true, true);
  } else {
    if (hadDeferred) scheduleSync(0);
    focusById(entry?.id ?? null);
  }
}

let reloadBusy = false;
type ReloadOpts = { keepScroll?: boolean; prefsLoaded?: boolean };
let reloadPending: { opts: ReloadOpts; waiters: Array<(ok: boolean) => void> } | null = null;

/**
 * 重新读取条目并重绘。并发触发时合并成「当前这次 + 最多一次补刷」；
 * 排队中的调用方会等到补刷完成后再继续（例如保存后定位新条目）；
 * 读取失败只保留当前画面并记一条警告，不抛成未处理异常，下次事件会自动重试。
 */
function reload(opts: ReloadOpts = {}): Promise<boolean> {
  if (reloadBusy) {
    if (!reloadPending) reloadPending = { opts: { ...opts }, waiters: [] };
    else Object.assign(reloadPending.opts, opts);
    return new Promise((resolve) => reloadPending!.waiters.push(resolve));
  }
  return runReload(opts);
}

async function runReload(opts: ReloadOpts): Promise<boolean> {
  reloadBusy = true;
  let ok = true;
  try {
    // 启动时已读过偏好，跳过重复读盘，缩短首屏关键路径
    if (!opts.prefsLoaded) await loadPrefs();
    sortMode = savedSort();
    const next = await loadEntries();
    const sig = `${dateStr(todayStart())}|${savedUseBadge()}|${sortMode}|${savedCustomOrder().join(",")}|${JSON.stringify(next)}`;
    entries = next;
    dataReady = true;
    // 条目有变化时立即重排本设备的提醒（后台也会滚动补排，这里让编辑后马上生效）
    void syncReminders();
    void syncCards();
    if (detail) {
      const found = entries.find((x) => x.id === detail!.id);
      if (found) detail = found;
      else {
        detail = null;
        restoreFocusId = null;
        const token = detailToken;
        detailToken = null;
        dropOverlayEntry(token);
      }
    }
    // 跨午夜日期变化或数据真的变了才重绘；宿主重复广播同一份数据时直接跳过，省掉一次整页重建
    if (sig !== entriesSignature) {
      entriesSignature = sig;
      void draw(opts);
    }
  } catch (err) {
    ok = false;
    console.warn("[countdown] 读取数据失败，稍后重试", err);
  } finally {
    reloadBusy = false;
    const pending = reloadPending;
    if (pending) {
      reloadPending = null;
      void runReload(pending.opts).then((next) => {
        for (const resolve of pending.waiters) resolve(next);
      });
    }
  }
  return ok;
}

/** 跨午夜：今天变了才重绘；用一个定时器调度，回到前台时再校准。 */
let currentDay = dateStr(todayStart());
let midnight = 0;
function scheduleMidnight() {
  if (midnight) window.clearTimeout(midnight);
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  midnight = window.setTimeout(() => {
    const day = dateStr(todayStart());
    if (day !== currentDay) {
      currentDay = day;
      void reload({ keepScroll: true });
    }
    scheduleMidnight();
  }, next - now.getTime() + 50);
}
/** 合并短时间内的多次同步触发（回前台、重新获得焦点、存储数据事件），避免重复读取整库。 */
let syncTimer = 0;
/** 表单打开期间到达的数据事件：先记下，等表单关闭时再补一次同步，避免白白丢掉外部改动。 */
let syncDeferred = false;
function scheduleSync(delay: number) {
  if (syncTimer) return;
  syncTimer = window.setTimeout(() => {
    syncTimer = 0;
    if (formOpen) {
      syncDeferred = true;
      return;
    }
    void reload({ keepScroll: true });
  }, delay);
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") {
    // 退到后台时清掉跨午夜定时器，回到前台再按当前时间重排，避免冻结期间挂起的定时器
    if (midnight) window.clearTimeout(midnight);
    midnight = 0;
    return;
  }
  const day = dateStr(todayStart());
  if (day !== currentDay) currentDay = day;
  // 回到前台时按当前时间重排；同时重新读取存储，接住设置页里的归档/批量删除改动
  scheduleSync(0);
  // 若用户刚从通知点进来，这里接住后台稍晚写下的点击标记
  void checkReminderTap();
  // 休眠后原定时器可能延迟，回到前台时按当前时间重新对齐
  scheduleMidnight();
});
// 从宿主设置页返回时窗口重新获得焦点，也同步一次存储
window.addEventListener("focus", () => {
  if (formOpen || document.visibilityState === "hidden") return;
  scheduleSync(150);
  void checkReminderTap();
});

syncContext();
// 主页只有纵向列表与拖动手柄，没有横向翻页，交给宿主识别右滑拉出左栏
nt.ui.sidebarSwipe(true);
// 横竖屏或宽度变化跨越 480px 时，同步英文分类标签的缩写/完整写法
function syncTabLabels() {
  const compact = !wideQuery.matches;
  for (const opt of app.querySelectorAll<HTMLOptionElement>(".filter-seg option")) {
    const next = tabLabel(opt.value, compact);
    if (opt.textContent !== next) opt.textContent = next;
  }
}
wideQuery.addEventListener("change", syncTabLabels);
// 数据事件可能短时连续到达，与前台恢复 / 焦点同步合并成一次尾部刷新
nt.on("data", () => scheduleSync(60));
nt.on("context", () => {
  syncContext();
  // 首次读取完成前不重绘：否则会用空数组得出「还没有日子」的错误结论
  if (!dataReady) return;
  draw({ keepScroll: true, rebuild: true });
});

async function start(attempt = 0) {
  await loadPrefs();
  filter = savedFilter();
  sortMode = savedSort();
  const ok = await reload({ prefsLoaded: true });
  if (!ok && attempt < 2) {
    // 启动瞬间存储偶发不可用（例如刚从上一次后台清理中恢复）：先画出界面骨架再重试
    if (!app.querySelector(".page")) void draw();
    window.setTimeout(() => void start(attempt + 1), 400);
    return;
  }
  if (!app.querySelector(".page")) void draw();
  currentDay = dateStr(todayStart());
  scheduleMidnight();
  // 通知点击打开插件后，等后台把点击事件交过来并写下标记
  scheduleReminderTapChecks();
}
// 同步先画出与卡片等高的骨架：切换进页面时立刻有结构，不必等存储往返
draw();
void start();
