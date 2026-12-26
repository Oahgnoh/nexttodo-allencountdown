/** 中英文案。界面跟随 nt.context.language。 */

import type { Display } from "./model";

export type Lang = "zh" | "en";

export function lang(): Lang {
  return nt.context.language === "en" ? "en" : "zh";
}

type Pair = [string, string];

const DICT: Record<string, Pair> = {
  tabAll: ["所有", "All"],
  tabAnniversary: ["纪念日", "Anniversary"],
  tabCountdown: ["倒数日", "Countdown"],
  tabBirthday: ["生日", "Birthday"],
  // 窄屏英文：原生分段控件五列等宽，长词会被裁切，改用通用缩写
  tabAllShort: ["所有", "All"],
  tabAnniversaryShort: ["纪念日", "Anniv."],
  tabCountdownShort: ["倒数日", "D-Day"],
  tabBirthdayShort: ["生日", "Bday"],
  // 卡片副标签：只说明语义，不再重复大数字
  labelAccumulated: ["累计", "so far"],
  labelRemaining: ["距目标日", "left"],
  labelToBirthday: ["距生日", "left"],
  labelElapsed: ["已过", "ago"],
  labelNotYet: ["距起始日", "upcoming"],
  today: ["就是今天", "Today"],
  years: ["已满 {n} 周年", "Year {n}"],
  yearsOld: ["{n} 周岁", "Age {n}"],
  ageUnit: ["周岁", " yrs"],
  anniversaryUnit: ["周年", " yrs"],
  add: ["新建", "New"],
  edit: ["编辑", "Edit"],
  createAnniversary: ["新建纪念日", "New anniversary"],
  createCountdown: ["新建倒数日", "New countdown"],
  createBirthday: ["新建生日", "New birthday"],
  editAnniversary: ["编辑纪念日", "Edit anniversary"],
  editCountdown: ["编辑倒数日", "Edit countdown"],
  editBirthday: ["编辑生日", "Edit birthday"],
  typeAnniversary: ["纪念日", "Anniversary"],
  typeCountdown: ["倒数日", "Countdown"],
  typeBirthday: ["生日", "Birthday"],
  icon: ["图标", "Icon"],
  // 图标选择面板的无障碍名称
  "icon:heart": ["爱心", "Heart"],
  "icon:heart-pulse": ["健康", "Health"],
  "icon:users": ["家人", "Family"],
  "icon:baby": ["宝宝", "Baby"],
  "icon:paw-print": ["宠物", "Pet"],
  "icon:flower-2": ["花朵", "Flower"],
  "icon:gift": ["礼物", "Gift"],
  "icon:cake": ["蛋糕", "Cake"],
  "icon:party-popper": ["庆祝", "Celebrate"],
  "icon:gem": ["珍贵", "Gem"],
  "icon:sparkles": ["闪光", "Sparkles"],
  "icon:star": ["星星", "Star"],
  "icon:calendar": ["日历", "Calendar"],
  "icon:calendar-heart": ["重要日子", "Special day"],
  "icon:clock": ["时钟", "Clock"],
  "icon:timer": ["计时", "Timer"],
  "icon:hourglass": ["沙漏", "Hourglass"],
  "icon:alarm-clock": ["闹钟", "Alarm"],
  "icon:flag": ["里程碑", "Milestone"],
  "icon:trophy": ["成就", "Trophy"],
  "icon:award": ["荣誉", "Award"],
  "icon:medal": ["奖章", "Medal"],
  "icon:target": ["目标", "Goal"],
  "icon:rocket": ["启程", "Launch"],
  "icon:flame": ["坚持", "Streak"],
  "icon:zap": ["闪电", "Bolt"],
  "icon:bell": ["提醒", "Reminder"],
  "icon:coffee": ["咖啡", "Coffee"],
  "icon:utensils": ["美食", "Food"],
  "icon:shopping-cart": ["购物", "Shopping"],
  "icon:wallet": ["钱包", "Wallet"],
  "icon:piggy-bank": ["储蓄", "Savings"],
  "icon:plane": ["旅行", "Travel"],
  "icon:car": ["汽车", "Car"],
  "icon:train-front": ["火车", "Train"],
  "icon:ship": ["邮轮", "Cruise"],
  "icon:bike": ["骑行", "Cycling"],
  "icon:map-pin": ["地点", "Place"],
  "icon:house": ["家", "Home"],
  "icon:tent": ["露营", "Camping"],
  "icon:mountain": ["登山", "Mountain"],
  "icon:camera": ["拍照", "Photo"],
  "icon:palette": ["画画", "Art"],
  "icon:eighth-notes": ["音乐", "Music"],
  "icon:gamepad-2": ["游戏", "Gaming"],
  "icon:book-open": ["阅读", "Reading"],
  "icon:graduation-cap": ["毕业", "Graduation"],
  "icon:lightbulb": ["想法", "Idea"],
  "icon:briefcase": ["工作", "Work"],
  "icon:laptop": ["电脑", "Tech"],
  "icon:code": ["编程", "Code"],
  "icon:dumbbell": ["健身", "Fitness"],
  "icon:pill": ["药物", "Medicine"],
  "icon:stethoscope": ["体检", "Checkup"],
  "icon:shirt": ["穿搭", "Outfit"],
  "icon:wrench": ["手工", "DIY"],
  "icon:leaf": ["自然", "Nature"],
  "icon:sun": ["晴天", "Sunny"],
  "icon:moon": ["夜晚", "Night"],
  "icon:snowflake": ["冬天", "Winter"],
  name: ["名称", "Name"],
  namePlaceholder: ["给它起个名字", "Give it a name"],
  note: ["备注", "Note"],
  notePlaceholder: ["添加备注（可选）", "Add a note (optional)"],
  date: ["日期", "Date"],
  // 详情页的日期行标签
  startDate: ["起始日", "Start date"],
  targetDate: ["目标日", "Target date"],
  nextOccurrence: ["下一次", "Next"],
  nextBirthday: ["下次生日", "Next birthday"],
  birthDate: ["出生日期", "Birth date"],
  monthDayOnly: ["只记月日", "Month and day only"],
  monthDayHint: ["每年重复，不计算年龄", "Repeats yearly without showing age"],
  nextAnniversary: ["距 {n} 周年纪念日", "To year {n}"],
  toYears: ["距第 {n} 周年", "To year {n}"],
  timing: ["计时方式", "Timing"],
  timingUp: ["正计时", "Count up"],
  timingDown: ["倒计时", "Count down"],
  startDayOne: ["起始日算作第 1 天", "Count start day as day 1"],
  turning: ["将满 {n} 岁", "Turning {n}"],
  color: ["颜色", "Color"],
  colorBlue: ["蓝色", "Blue"],
  colorTeal: ["青色", "Teal"],
  colorGreen: ["绿色", "Green"],
  colorOrange: ["橙色", "Orange"],
  colorRed: ["红色", "Red"],
  colorPink: ["粉色", "Pink"],
  colorPurple: ["紫色", "Purple"],
  colorIndigo: ["靛蓝", "Indigo"],
  colorBlack: ["黑色", "Black"],
  colorWhite: ["白色", "White"],
  shape: ["形状", "Shape"],
  shapeCircle: ["圆形", "Circle"],
  shapeRounded: ["圆角方形", "Rounded"],
  badge: ["周岁徽章", "Age badge"],
  badgeAnniversary: ["周年徽章", "Anniversary badge"],
  badgeGold: ["香槟", "Champagne"],
  badgeSilver: ["冷银", "Silver"],
  badgePeach: ["蜜桃", "Peach"],
  badgePorcelain: ["白瓷", "Porcelain"],
  actions: ["操作", "Actions"],
  actionsFor: ["「{name}」的操作", "Actions for {name}"],
  repeat: ["重复", "Repeat"],
  repeatNone: ["不重复", "Never"],
  repeatDaily: ["每天", "Daily"],
  repeatWeekly: ["每周", "Weekly"],
  repeatMonthly: ["每月", "Monthly"],
  repeatYearly: ["每年", "Yearly"],
  repeatYearlyAnniversary: ["每年（周年）", "Yearly (anniversary)"],
  repeatYearlyLunar: ["每年（农历）", "Yearly (lunar)"],
  save: ["保存", "Save"],
  cancel: ["取消", "Cancel"],
  close: ["关闭", "Close"],
  back: ["返回", "Back"],
  delete: ["删除", "Delete"],
  pin: ["置顶", "Pin"],
  unpin: ["取消置顶", "Unpin"],
  pinned: ["已置顶", "Pinned"],
  pinLimit: ["最多置顶 3 个", "Up to 3 pinned"],
  archive: ["归档", "Archive"],
  unarchive: ["取消归档", "Restore"],
  archived: ["已归档", "Archived"],
  nextOn: ["下次 {date}", "{date}"],
  repeatTodayNote: ["（{repeat}）", "({repeat})"],
  deleted: ["已删除「{name}」", "Deleted “{name}”"],
  archivedOne: ["已归档「{name}」", "Archived “{name}”"],
  draftDiscarded: ["已放弃未保存的内容", "Unsaved changes discarded"],
  restore: ["恢复", "Restore"],
  undo: ["撤销", "Undo"],
  // 排序：主页右上角按钮、系统下拉菜单与自定义拖动
  sort: ["排序", "Sort"],
  sortCustom: ["自定义", "Custom"],
  sortTimeAsc: ["时间正序", "Time ascending"],
  sortTimeDesc: ["时间倒序", "Time descending"],
  sortCurrent: ["排序：{mode}", "Sort: {mode}"],
  dragHandleFor: ["拖动「{name}」排序，或按上下方向键移动", "Drag {name} to reorder, or press Up/Down"],
  dragHint: ["拖动右侧手柄调整顺序 · 长按卡片可编辑", "Drag the handle to reorder · Long-press a card to edit"],
  movedTo: ["已移到第 {n} 位", "Moved to position {n}"],
  nameRequired: ["请输入名称", "Please enter a name"],
  dateRequired: ["请选择日期", "Please choose a date"],
  saveFailed: ["保存失败，请重试", "Couldn't save. Please try again"],
  formOpenFailed: ["无法打开表单，请重试", "Couldn't open the form. Please try again"],
  formCloseFailed: ["表单未能关闭，内容仍在，请重试", "Couldn't close the form. Your changes are still here; please try again"],
  saveMissing: ["这条记录已被删除，无法保存。你的草稿仍保留在此表单中。", "This entry was deleted and can no longer be saved. Your draft is still in this form."],
  saveConflict: ["此条目在别处也改了：{fields}。确定后，这些冲突项使用你的版本，其他改动会合并。取消则不保存，保留草稿。", "This entry was also edited elsewhere: {fields}. Confirm to use your version for these conflicts and merge the other changes. Cancel to keep your draft without saving."],
  saveScheduleField: ["类型和日程规则", "type and date rules"],
  longPressHint: ["长按卡片可编辑 · 置顶 · 归档 · 删除", "Long-press a card to edit, pin, archive or delete"],
  emptyAll: ["还没有日子", "No dates yet"],
  emptyAllSub: ["点右下角「新建」添加一个", "Tap New to add one"],
  emptyAnniversary: ["这里还没有纪念日", "No anniversaries here"],
  emptyCountdown: ["这里还没有倒数日", "No countdowns here"],
  emptyBirthday: ["这里还没有生日", "No birthdays here"],
  emptyArchived: ["还没有归档的日子", "Nothing archived yet"],
  // 设置页：归档管理与批量删除
  useBadge: ["使用徽章", "Use badges"],
  badgeTitle: ["徽章", "Badges"],
  useBadgeSub: ["显示在置顶卡片和详情页", "Shown on pinned cards and details"],
  deleteConfirm: ["确定删除「{name}」？删除后 6 秒内可撤销。", "Delete “{name}”? You can undo within 6 seconds."],
  batchDeleteConfirm: ["确定删除选中的 {n} 个日子？删除后 6 秒内可撤销。", "Delete the {n} selected dates? You can undo within 6 seconds."],
  savedToast: ["已保存", "Saved"],
  unpinned: ["已取消置顶", "Unpinned"],
  restored: ["已恢复", "Restored"],
  backupTitle: ["数据备份", "Backup"],
  backupSub: ["导出全部日子为 JSON 文件，或从备份文件导入。同一条目会被覆盖，新增的会保留。", "Export all dates as a JSON file, or import a backup. Entries with the same ID are replaced; new ones are kept."],
  exportBackup: ["导出备份", "Export"],
  importBackup: ["导入备份", "Import"],
  exportDone: ["备份已导出", "Backup exported"],
  exportFailed: ["导出失败：{reason}", "Export failed: {reason}"],
  importConfirm: ["导入备份中的 {n} 条记录？同一条目将被覆盖。", "Import {n} entries from the backup? Entries with the same ID will be replaced."],
  importDone: ["已导入 {n} 条", "Imported {n} entries"],
  importInvalid: ["备份文件格式不正确", "Invalid backup file"],
  importFailed: ["导入失败：{reason}", "Import failed: {reason}"],
  archiveSectionSub: ["主页长按卡片选择「归档」后会收进这里", "Long-press a card on the main page and choose Archive to keep it here"],
  batchTitle: ["批量删除", "Batch delete"],
  batchSub: ["勾选多个日子后一起删除，删除后 6 秒内可在下方撤销", "Select several dates to delete together; undo below within 6 seconds"],
  selectAll: ["全选", "Select all"],
  clearAll: ["取消全选", "Clear"],
  selectedCount: ["已选 {n} 项", "{n} selected"],
  deleteSelected: ["删除所选（{n}）", "Delete {n}"],
  deletedMany: ["已删除 {n} 个日子", "Deleted {n} dates"],
  deletedManyOne: ["已删除 1 个日子", "Deleted 1 date"],
  deleteFailed: ["部分日子删除失败，请重试", "Some dates couldn't be deleted. Please try again"],
  unarchiveFailed: ["操作失败，请重试", "Couldn't update. Please try again"],
  loadFailed: ["读取数据失败，请稍后重试", "Couldn't load your data. Please try again"],
  // “接下来”顶部面板与全部列表对话框
  panelTitle: ["倒数纪念日", "Dates"],
  panelAll: ["全部", "All"],
  panelAllAria: ["查看全部 {n} 个日子", "View all {n} dates"],
  panelHeader: ["显示标题栏", "Show header"],
  panelHeaderSub: ["关闭后隐藏标题与「全部」，仅保留轻量箭头入口", "Hide the title and All text; a light arrow still opens All"],
  panelToYears: ["距 {n} 周年", "To year {n}"],
  panelStyle: ["「接下来」面板", "“Next” panel"],
  panelStyleSub: ["在顶部显示最近 3 个日子", "Shows the next 3 dates above"],
  panelStyleList: ["列表", "List"],
  panelStylePills: ["胶囊", "Pills"],
  // 新建/编辑页的实时摘要
  previewUntil: ["还有 {n} 天", "{n} days left"],
  previewSince: ["已经 {n} 天", "{n} days so far"],
  previewPassed: ["已过 {n} 天", "{n} days ago"],
  // 英文单数单独一份文案，避免出现 1 days
  previewUntilOne: ["还有 1 天", "1 day left"],
  previewSinceOne: ["已经 1 天", "1 day so far"],
  previewPassedOne: ["已过 1 天", "1 day ago"],
  previewToday: ["就是今天", "Today"],
  // 农历选择器
  calendarSystem: ["历法", "Calendar"],
  solarCalendar: ["公历", "Solar"],
  lunarCalendar: ["农历", "Lunar"],
  lunarPickerTitle: ["选择农历日期", "Pick lunar date"],
  lunarCorrespond: ["对应公历 {date}", "Gregorian: {date}"],
  lunarYearOption: ["{y}年", "{y}"],
  solarPickerTitle: ["选择日期", "Pick a date"],
  solarCorrespond: ["对应农历 {date}", "Lunar: {date}"],
  solarYearCol: ["年份", "Year"],
  solarMonthCol: ["月份", "Month"],
  solarDayCol: ["日期", "Day"],
  lunarConfirm: ["确定", "Done"],
  lunarYearCol: ["农历年份", "Lunar year"],
  lunarMonthCol: ["农历月份", "Lunar month"],
  lunarDayCol: ["农历日期", "Lunar day"],
  // 日期提醒：表单多选、设置页总开关与时间、排程状态、通知文案
  remind: ["提醒", "Remind"],
  remindTitle: ["日期提醒", "Date reminders"],
  remindSectionSub: ["在重要日子的当天或提前若干天发出通知，可在每个日子中单独选择", "Notify on the day or days before important dates; choose per date"],
  remindSwitch: ["开启日期提醒", "Enable reminders"],
  remindSwitchSub: ["使用系统通知提醒重要日子", "Use system notifications for important dates"],
  remindTime: ["默认提醒时间", "Default reminder time"],
  remindTimeSub: ["所选提醒档位在这天按此时间发出通知", "Notifications arrive at this time on each selected day"],
  remindUnsupported: ["当前设备无法发送通知（网页版不支持）", "Notifications aren't available on this device (web not supported)"],
  remindStatusOff: ["提醒已关闭", "Reminders are off"],
  remindStatusNone: ["近 30 天没有待提醒的日子", "No reminders in the next 30 days"],
  remindStatusCount: ["已排程 {n} 条 · 下一条：{when}「{title}」", "{n} scheduled · Next: {when} “{title}”"],
  remindStatusFull: ["已排满 20 条，更远的提醒会在临近时自动补上", "All 20 slots are in use; later reminders are added as they near"],
  remindFormOff: ["提醒总开关已关闭", "Reminders are off"],
  remindFormUnsupported: ["当前设备无法发送通知", "Notifications aren't available here"],
  remindFormAt: ["默认时间 {time}", "Default time {time}"],
  remindChipOnDay: ["当天", "On day"],
  remindChipBeforeOne: ["提前1天", "1d before"],
  remindChipBefore: ["提前{n}天", "{n}d before"],
  remindChipNone: ["不提醒", "Off"],
  remindNotifToday: ["{name} · 今天", "{name} · Today"],
  remindNotifBeforeOne: ["{name} · 还有 1 天", "{name} · 1 day left"],
  remindNotifBefore: ["{name} · 还有 {n} 天", "{name} · {n} days left"],
  remindNotifBody: ["{date} · {type}", "{date} · {type}"],
  remindActionOpen: ["查看", "View"],
  cardSectionTitle: ["插件卡片", "Plugin cards"],
  cardSectionSub: ["把最重要的日子与主页前三项显示在手机小组件与电脑菜单栏的「插件卡片」中", "Show your top days and the first three from home in the phone widget and desktop menu bar's plugin cards"],
  cardSwitch: ["发布插件卡片", "Publish plugin cards"],
  cardSwitchSub: ["在系统小组件和其他插件页面展示置顶的日子及前三项列表", "Show pinned days and the top 3 list on system widgets and other plugins' pages"],
  cardEntryLabel: ["卡片 {n} · 展示的日子", "Card {n} · Day shown"],
  cardEntryMeta: ["默认跟随置顶第 {n} 个日子，也可指定某条", "Follows pinned day #{n} by default, or pick one"],
  cardEntryAuto: ["自动 · 置顶第 {n} 个日子", "Auto · pinned day #{n}"],
  cardEntryValueAuto: ["自动", "Auto"],
  cardUnsupported: ["当前宿主不支持插件卡片", "Plugin cards aren't available on this host"],
  cardStatusOff: ["插件卡片已关闭", "Plugin card is off"],
  cardStatusNone: ["还没有任何日子，卡片已撤下", "No dates yet, card taken down"],
  cardStatusOn: ["卡片内容：{content}", "Card: {content}"],
  cardSlotEmpty: ["卡片 {n}：无对应日子，已撤下", "Card {n}: no day, taken down"],
  cardListTitle: ["倒数纪念日 · 前三项", "Dates · Top 3"],
  cardListEmpty: ["前三项列表：无对应日子，已撤下", "Top 3 list: no days, taken down"],
  cardVerbToday: ["就是今天", "Today"],
  cardVerbPassed: ["已经", "For"],
  cardYearOf: ["第 {n} 周年", "Year {n}"],
  // 卡片状态胶囊：与主页一致的语义说明（距生日 / 距目标日 / 距 N 周年 / 累计 / 已过）
  cardPillToBirthday: ["距生日", "To birthday"],
  cardPillRemaining: ["距目标日", "To target"],
  cardPillNotYet: ["距起始日", "To start"],
  cardPillToYears: ["距 {n} 周年", "To year {n}"],
  cardPillAccumulated: ["累计", "Total"],
  cardPillElapsed: ["已过", "Passed"],
};

const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS_ZH = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const WEEKDAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** 表单里的完整日期（含年份与星期），避免只看到「12月16日」难以确认年份。 */
export function formatFormDate(d: Date): string {
  const y = d.getFullYear();
  const m = d.getMonth();
  const day = d.getDate();
  const w = d.getDay();
  if (lang() === "zh") return `${y}年${m + 1}月${day}日 ${WEEKDAYS_ZH[w]}`;
  return `${WEEKDAYS_EN[w]}, ${MONTHS_EN[m]} ${day}, ${y}`;
}

/** 置顶卡片左下角的日期：只到年月日，英文用缩写月份，节省横向空间。 */
export function formatShortDate(d: Date): string {
  if (lang() === "zh") return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  return `${MONTHS_EN[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/** 卡片上的短日期：同年只到月日，跨年补年份，用于重复日子的「下次」说明。 */
export function formatCardDate(d: Date, today: Date): string {
  const sameYear = d.getFullYear() === today.getFullYear();
  if (lang() === "zh") {
    return sameYear ? `${d.getMonth() + 1}月${d.getDate()}日` : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  }
  return sameYear
    ? `${MONTHS_EN[d.getMonth()]} ${d.getDate()}`
    : `${MONTHS_EN[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/** 通知正文里的短日期（不带年份）：中文「9月1日」，英文「Sep 1」。 */
export function shortDateLabel(d: Date): string {
  return lang() === "zh" ? `${d.getMonth() + 1}月${d.getDate()}日` : `${MONTHS_EN[d.getMonth()]} ${d.getDate()}`;
}

/** 表单里的提醒档位名称：当天 / 提前 1 天 / 提前 N 天。 */
export function remindChipLabel(days: number): string {
  if (days === 0) return t("remindChipOnDay");
  return days === 1 ? t("remindChipBeforeOne") : t("remindChipBefore", { n: days });
}

/** 天数单位：英文按单复数取 day / days。 */
export function dayUnit(n?: number | string): string {
  if (lang() === "zh") return "天";
  return Number(n) === 1 ? "day" : "days";
}

/** 表单摘要与详情信息行的天数短语，英文自动处理单复数。 */
export function previewText(kind: "Until" | "Since" | "Passed", n: number): string {
  const one = lang() === "en" && Number(n) === 1;
  return t(`preview${kind}${one ? "One" : ""}`, { n });
}

export function t(key: string, args?: Record<string, string | number>): string {
  const pair = DICT[key] ?? [key, key];
  let text = lang() === "zh" ? pair[0] : pair[1];
  if (args) {
    for (const [k, v] of Object.entries(args)) text = text.replaceAll(`{${k}}`, String(v));
  }
  return text;
}

/** 分类标签：英文在窄屏（四列等宽放不下长词）用缩写，宽屏用完整单词。 */
export function tabLabel(value: string, compact: boolean): string {
  const suffix = compact && lang() === "en" ? "Short" : "";
  return t(`tab${value.charAt(0).toUpperCase()}${value.slice(1)}${suffix}`);
}

export function iconLabel(name: string): string {
  return t(`icon:${name}`);
}

export function repeatLabel(r: string, type?: string): string {
  if (type === "anniversary" && r === "yearly") return t("repeatYearlyAnniversary");
  return t(`repeat${r.charAt(0).toUpperCase()}${r.slice(1)}`);
}

/** 面板与全部列表里数字右侧的语义说明（生日「距生日」、倒数日「距目标日」、周年「距 N 周年」等）；今天为空。 */
export function displayCaption(d: Display): string {
  switch (d.captionKey) {
    case "toBirthday": return t("labelToBirthday");
    case "remaining": return t("labelRemaining");
    case "notYet": return t("labelNotYet");
    case "toYears": return t("panelToYears", { n: d.captionArg ?? 0 });
    case "years": return t("years", { n: d.captionArg ?? 0 });
    case "accumulated": return t("labelAccumulated");
    case "elapsed": return t("labelElapsed");
    case "today": return "";
  }
}

const LUNAR_MONTHS_ZH = ["正月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "冬月", "腊月"];
const LUNAR_DAY_TENS_ZH = ["初", "十", "廿", "三"];
const LUNAR_DIGITS_ZH = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];

/** 农历月份名称：中文「正月…腊月」，闰月前缀「闰」；英文「Month 8 / Leap month 8」。 */
export function lunarMonthName(month: number, leap: boolean): string {
  const m = Math.min(12, Math.max(1, month));
  if (lang() === "zh") return `${leap ? "闰" : ""}${LUNAR_MONTHS_ZH[m - 1]}`;
  return `${leap ? "Leap month " : "Month "}${m}`;
}

/** 农历日名称：中文「初一…三十」；英文「Day 15」。 */
export function lunarDayName(day: number): string {
  const d = Math.min(30, Math.max(1, day));
  if (lang() === "zh") {
    if (d === 10) return "初十";
    if (d === 20) return "二十";
    if (d === 30) return "三十";
    return `${LUNAR_DAY_TENS_ZH[Math.floor(d / 10)]}${LUNAR_DIGITS_ZH[d % 10]}`;
  }
  return `Day ${d}`;
}

/** 公历滚轮各列文案：中文带单位，英文年份/日直接数字、月份用缩写。 */
export function solarYearOption(year: number): string {
  return lang() === "zh" ? `${year}年` : String(year);
}
export function solarMonthOption(month: number): string {
  const m = Math.min(12, Math.max(1, month));
  return lang() === "zh" ? `${m}月` : MONTHS_EN[m - 1];
}
export function solarDayOption(day: number): string {
  return lang() === "zh" ? `${day}日` : String(day);
}

/** 不带「农历」前缀的带年日期：中文「1970年冬月廿七」；英文「1970, 11/27」。供已有前缀的文案拼接。 */
export function lunarDateWithYear(l: { month: number; day: number; leap: boolean }, year: number): string {
  if (lang() === "zh") return `${year}年${lunarMonthName(l.month, l.leap)}${lunarDayName(l.day)}`;
  return `${year}, ${l.leap ? "leap " : ""}${l.month}/${l.day}`;
}

/** 带农历年的完整农历日期：中文「农历 1970年冬月廿七」；英文「Lunar 1970, 11/27」。 */
export function lunarLabelWithYear(l: { month: number; day: number; leap: boolean }, year: number): string {
  if (lang() === "zh") return `农历 ${lunarDateWithYear(l, year)}`;
  return `Lunar ${lunarDateWithYear(l, year)}`;
}
