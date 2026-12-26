/** 日期计算、周年推算、迁移与存储格式的单元测试（不依赖浏览器）。 */
export default async function runModelTests(m, i18n, lunar, entryDate, zodiac) {
  const { displayOf, parseDate, occurrenceOnOrAfter, ageOf, isValidDate, newEntry } = m;

  let pass = 0;
  let fail = 0;
  const eq = (a, e, label) => {
    if (JSON.stringify(a) === JSON.stringify(e)) pass++;
    else {
      fail++;
      console.log(`FAIL ${label}: got ${JSON.stringify(a)} expect ${JSON.stringify(e)}`);
    }
  };
  const mk = (type, date, repeat = "none", timing = "up", color) => ({
    id: "x",
    type,
    icon: "",
    color,
    name: "x",
    date,
    repeat,
    timing,
    pinned: false,
    order: 0,
    createdAt: 0,
  });
  const T = (y, mo, d) => new Date(y, mo - 1, d);

  // 1 纪念日累计 / 今天 / 周年
  eq(displayOf(mk("anniversary", "2024-01-01"), T(2024, 1, 10)).number, "9", "纪念日累计9天");
  const annToday = displayOf(mk("anniversary", "2024-01-01", "yearly"), T(2024, 1, 1));
  eq([annToday.number, annToday.captionKey, annToday.sortValue], ["", "today", 0], "纪念日当天无数字/今天/排序最前");
  eq(displayOf(mk("anniversary", "2024-01-01", "yearly"), T(2025, 1, 1)).captionKey, "years", "周年当天也显示周年");
  eq(displayOf(mk("anniversary", "2024-01-01", "yearly"), T(2025, 1, 1)).captionArg, 1, "周年数=1");
  eq(displayOf(mk("anniversary", "2024-01-01"), T(2024, 1, 10)).captionKey, "accumulated", "非周年=累计");

  // 1b 纪念日正计时「起始日算第 1 天」（仅纪念日正计时，且不改变今天/排序判定）
  const dayOne = (date, today, repeat = "none", timing = "up") =>
    displayOf({ ...mk("anniversary", date, repeat, timing), startDayOne: true }, today);
  eq(dayOne("2024-12-21", T(2024, 12, 21)).number, "1", "起始日为第1天：当天显示1天");
  eq(dayOne("2024-12-21", T(2024, 12, 21)).captionKey, "accumulated", "起始日为第1天：当天仍按累计展示");
  eq(dayOne("2024-12-21", T(2024, 12, 21)).sortValue, 0, "起始日为第1天：当天排序仍为今天");
  eq(dayOne("2024-12-21", T(2024, 12, 22)).number, "2", "起始日为第1天：次日显示2天");
  eq(
    dayOne("2024-12-21", T(2024, 12, 22)).sortValue,
    displayOf(mk("anniversary", "2024-12-21"), T(2024, 12, 22)).sortValue,
    "起始日为第1天不改变排序值",
  );
  eq(dayOne("2024-12-21", T(2024, 12, 20)).captionKey, "notYet", "起始日未到不受第1天影响");
  const firstYear = dayOne("2024-12-21", T(2025, 12, 21), "yearly");
  eq([firstYear.number, firstYear.captionKey, firstYear.captionArg], ["366", "years", 1], "年度纪念日天数+1但周年仍为1");
  eq(displayOf({ ...mk("anniversary", "2024-12-21", "yearly", "down"), startDayOne: true }, T(2024, 12, 22)).number, "1", "倒计时模式忽略起始日第1天");
  eq(displayOf({ ...mk("countdown", "2024-12-21"), startDayOne: true }, T(2024, 12, 22)).number, "1", "倒数日已过不受第1天影响");
  const migratedDayOne = m.normalizeEntry({ v: 8, id: "a", type: "anniversary", name: "x", date: "2024-12-21", repeat: "none", timing: "up", startDayOne: true });
  eq(migratedDayOne.startDayOne, true, "迁移保留纪念日起始日第1天");
  const migratedOther = m.normalizeEntry({ v: 8, id: "b", type: "countdown", name: "x", date: "2024-12-21", repeat: "none", startDayOne: true });
  eq(migratedOther.startDayOne, false, "非纪念日不保留起始日第1天");
  const legacyAnn = m.normalizeEntry({ v: 8, id: "c", type: "anniversary", name: "x", date: "2024-12-21", repeat: "none" });
  eq(legacyAnn.startDayOne, false, "旧纪念日默认起始日为第0天");
  eq(newEntry("anniversary", 0).startDayOne, false, "新建纪念日默认起始日为第0天");

  // 2 未来纪念日
  const futureAnn = displayOf(mk("anniversary", "2030-01-01"), T(2024, 1, 1));
  eq(futureAnn.number, String((T(2030, 1, 1) - T(2024, 1, 1)) / 86400000), "未来纪念日剩余天数");
  eq(futureAnn.captionKey, "notYet", "未来纪念日=notYet");
  eq(futureAnn.sortValue, Number(futureAnn.number), "未来纪念日 sortValue=剩余天数");

  // 3 排序：今天 < 未来近 < 未来远 < 已过近 < 已过远
  const today = T(2024, 6, 1);
  const vals = [
    mk("anniversary", "2024-06-01"), // today 0
    mk("countdown", "2024-06-05"), // 4
    mk("birthday", "2000-07-01"), // 30
    mk("anniversary", "2024-05-30"), // 已过2
    mk("countdown", "2024-01-01"), // 已过152
  ].map((e) => displayOf(e, today).sortValue);
  eq([...vals].sort((a, b) => a - b), vals, "排序值单调递增");

  // 4 倒数日剩余/已过
  eq(displayOf(mk("countdown", "2024-12-25"), T(2024, 12, 20)).number, "5", "倒数日剩余5");
  eq(displayOf(mk("countdown", "2024-12-01"), T(2024, 12, 20)).captionKey, "elapsed", "倒数日已过");
  eq(displayOf(mk("countdown", "2024-12-01"), T(2024, 12, 20)).number, "19", "倒数日已过19");

  // 5 生日跨年
  const bd = displayOf(mk("birthday", "1990-03-15"), T(2024, 3, 20));
  eq(bd.number, "360", "生日跨年剩余360");
  eq(displayOf(mk("birthday", "1990-03-15"), T(2024, 3, 15)).captionKey, "today", "生日当天");

  // 6 闰年 2/29 生日：非闰年按 2/28
  eq(occurrenceOnOrAfter(parseDate("2000-02-29"), "yearly", T(2023, 3, 1)).toDateString(), T(2024, 2, 29).toDateString(), "2/29 下一次到闰年2/29");
  eq(occurrenceOnOrAfter(parseDate("2000-02-29"), "yearly", T(2023, 1, 1)).toDateString(), T(2023, 2, 28).toDateString(), "2/29 非闰年落到2/28");
  eq(ageOf(mk("birthday", "2000-02-29"), T(2025, 2, 28)), 25, "2/29 生日在非闰年2/28计满25");
  eq(ageOf(mk("birthday", "2000-02-29"), T(2025, 2, 27)), 24, "2/29 生日在2/27仍24");
  const leapDay = m.normalizeEntry(mk("birthday", "02-29"));
  eq([leapDay.date, leapDay.repeat, ageOf(leapDay, T(2025, 2, 28)), m.nextAgeOf(leapDay, T(2025, 3, 1))],
    ["02-29", "yearly", null, null], "无年份生日保留月日，不推算年龄");
  eq(displayOf(leapDay, T(2025, 2, 28)).captionKey, "today", "无年份闰日平年落二月末");
  eq(m.dateStr(m.nextOccurrenceFrom(leapDay, T(2027, 3, 1))), "2028-02-29", "无年份闰日跨年恢复 29 日");
  eq(m.normalizeEntry(mk("birthday", "02-30")), null, "非法公历月日不导入为今天");
  eq(m.normalizeEntry(mk("countdown", "02-20")), null, "倒数日必须有年份");
  const lunarLeap = m.normalizeEntry({ ...mk("birthday", "06-01"), lunar: { month: 6, day: 1, leap: true } });
  for (const year of [2025, 2026]) {
    const expected = lunar.lunarToSolar(year, 6, 1, year === 2025);
    eq(m.dateStr(m.nextOccurrenceFrom(lunarLeap, T(year, 3, 1))), m.dateStr(expected), "无年份闰月按发生年选择闰月或平月");
  }
  const lunarLast = m.normalizeEntry({ ...mk("birthday", "02-30"), lunar: { month: 2, day: 30, leap: false } });
  for (const year of [2025, 2026, 2027]) {
    const expected = lunar.lunarToSolar(year, 2, lunar.lunarDaysOf(year, 2, false), false);
    eq(m.dateStr(m.nextOccurrenceFrom(lunarLast, T(year, 2, 20))), m.dateStr(expected), "农历三十按当年大小月回退");
  }

  // 7 重复规则
  const weekly = occurrenceOnOrAfter(parseDate("2024-01-01"), "weekly", T(2024, 1, 10));
  eq([weekly.getMonth() + 1, weekly.getDate()], [1, 15], "每周重复");
  const monthly = occurrenceOnOrAfter(parseDate("2024-01-31"), "monthly", T(2024, 2, 1));
  eq([monthly.getMonth() + 1, monthly.getDate()], [2, 29], "每月31号→2/29");
  const monthly2 = occurrenceOnOrAfter(parseDate("2023-01-31"), "monthly", T(2023, 3, 1));
  eq([monthly2.getMonth() + 1, monthly2.getDate()], [3, 31], "每月31号→3/31");

  // 8 日期校验
  eq(isValidDate("2024-02-29"), true, "有效闰日");
  eq(isValidDate("2023-02-29"), false, "无效闰日");
  eq(isValidDate("2024-02-31"), false, "自动进位日期拒绝");
  eq(isValidDate(""), false, "空字符串拒绝");
  eq(isValidDate("2024-1-1"), false, "非补零拒绝");

  // 9 新建用 nt.id()
  const ne = newEntry("birthday", 1);
  eq(ne.id.startsWith("id-"), true, "新条目 id 来自 nt.id()");
  eq(ne.date, m.dateStr(new Date()), "新条目默认今天");
  eq(newEntry("anniversary", 1).repeat, "yearly", "新建纪念日默认每年（周年）重复");
  eq(newEntry("birthday", 1).repeat, "yearly", "新建生日默认每年重复");
  eq(newEntry("countdown", 1).repeat, "none", "新建倒数日默认不重复");

  // 10 下次周年推算
  const ann = (date, timing = "up") => ({ id: "x", type: "anniversary", icon: "heart", color: "orange", name: "x", date, repeat: "yearly", timing, pinned: false, order: 0, createdAt: 0 });
  const D = (s) => {
    const [y, mo, d] = s.split("-").map(Number);
    return new Date(y, mo - 1, d);
  };
  const fmt = (r) =>
    r && `${r.years}|${r.date.getFullYear()}-${String(r.date.getMonth() + 1).padStart(2, "0")}-${String(r.date.getDate()).padStart(2, "0")}|${r.days}`;
  const annCases = [
    ["2024-01-01", "2026-12-16", "3|2027-01-01|16"],
    ["2024-01-01", "2027-01-01", "3|2027-01-01|0"],
    ["2024-01-01", "2027-01-02", "4|2028-01-01|364"],
    ["2024-12-20", "2026-12-16", "2|2026-12-20|4"],
    ["2026-12-16", "2026-12-16", "1|2027-12-16|365"],
    ["2027-06-01", "2026-12-16", "0|2027-06-01|167"],
    ["2024-02-29", "2025-02-27", "1|2025-02-28|1"],
    ["2024-02-29", "2025-02-28", "1|2025-02-28|0"],
    ["2024-02-29", "2026-02-28", "2|2026-02-28|0"],
    ["2024-02-29", "2026-03-01", "3|2027-02-28|364"],
  ];
  for (const [base, day, exp] of annCases) {
    eq(fmt(m.nextAnniversaryOf(ann(base), D(day))), exp, `下次周年 ${base} @ ${day}`);
  }

  // 10b 纪念日倒计时模式的卡片展示（详情与排序仍用正计时 displayOf）
  const cd = (date, today, timing = "down") => {
    const { cardDisplayOf } = m;
    const r = cardDisplayOf(ann(date, timing), D(today));
    return `${r.number}|${r.captionKey}|${r.captionArg ?? ""}|${r.sortValue}`;
  };
  const baseAnn = m.displayOf(ann("2024-01-01"), D("2026-12-16"));
  eq(cd("2024-01-01", "2026-12-16"), "16|toYears|3|" + baseAnn.sortValue, "倒计时显示距3周年16天且排序不变");
  eq(
    cd("2024-01-01", "2026-12-16", "up"),
    `${baseAnn.number}|${baseAnn.captionKey}|${baseAnn.captionArg ?? ""}|${baseAnn.sortValue}`,
    "正计时与 displayOf 完全一致",
  );
  const baseAnnDay = m.displayOf(ann("2024-01-01"), D("2027-01-01"));
  eq(cd("2024-01-01", "2027-01-01"), `|years|3|${baseAnnDay.sortValue}`, "倒计时周年当天=第3周年且无数字");
  eq(cd("2027-06-01", "2026-12-16"), "167|notYet||167", "倒计时起始日未到沿用未到剩余天数");
  eq(cd("2024-02-29", "2025-02-27"), "1|toYears|1|" + m.displayOf(ann("2024-02-29"), D("2025-02-27")).sortValue, "倒计时闰日起始2/29在非闰年按2/28");
  eq(m.cardDisplayOf(mk("birthday", "1990-03-15", "yearly", "down"), T(2024, 3, 20)).captionKey, "toBirthday", "非纪念日忽略倒计时标记");
  eq(m.displayOf(ann("2024-01-01", "down"), D("2026-12-16")).captionKey, "years", "倒计时不影响详情使用的正计时数据");
  eq(m.cardDisplayOf(mk("anniversary", "2024-01-01", "none", "down"), T(2026, 12, 16)).captionKey, "accumulated", "不重复纪念日忽略倒计时标记");
  eq(m.cardDisplayOf(mk("anniversary", "2024-01-01", "none", "down"), T(2026, 12, 16)).number, m.displayOf(mk("anniversary", "2024-01-01", "none", "up"), T(2026, 12, 16)).number, "不重复纪念日倒计时与正计时展示一致");

  // 11 下次生日将满周岁
  eq(m.nextAgeOf(mk("birthday", "1990-03-15"), T(2024, 3, 20)), 35, "下次生日将满35");
  eq(m.nextAgeOf(mk("birthday", "1990-03-15"), T(2024, 3, 15)), 34, "生日当天等于当前周岁");
  eq(m.nextAgeOf(mk("birthday", "2000-02-29"), T(2025, 2, 27)), 25, "2/29 将满25");
  eq(m.nextAgeOf(mk("anniversary", "1990-03-15"), T(2024, 3, 20)), null, "非生日无将满周岁");

  // 12 存储格式带版本号，旧数据加载时自动迁移
  const storage = new Map();
  const original = globalThis.nt.storage;
  globalThis.nt.storage = {
    keys: async () => [...storage.keys()],
    get: async (k) => storage.get(k),
    set: async (k, v) => void storage.set(k, v),
    remove: async (k) => void storage.delete(k),
  };
  await m.saveEntry({
    id: "a",
    type: "anniversary",
    icon: "heart",
    name: "在一起",
    date: "2024-01-01",
    repeat: "yearly",
    timing: "down",
    color: "pink",
    shape: "rounded",
    note: "一起看海",
    pinned: true,
    archived: false,
    order: 3,
    createdAt: 123,
  });
  const saved = storage.get("entry/a");
  eq(
    [saved.v, saved.id, saved.name, saved.note, saved.pinned, saved.archived, saved.order, saved.timing, saved.color, saved.shape],
    [m.ENTRY_SCHEMA, "a", "在一起", "一起看海", true, false, 3, "down", "pink", "rounded"],
    "保存带 schema 版本与全部字段（含备注、归档、配色与形状）",
  );

  eq(saved.badge, "porcelain", "未指定徽章配色时按默认白瓷写出");

  storage.clear();
  storage.set("entry/old", { id: "old", type: "birthday", icon: "🎂", name: "旧生日", date: "2000-02-29", repeat: "none", remind: 5 });
  const loaded = await m.loadEntries();
  eq(loaded.length, 1, "旧数据可加载");
  eq([loaded[0].icon, loaded[0].repeat, loaded[0].pinned, loaded[0].date, loaded[0].timing, loaded[0].color, loaded[0].shape, loaded[0].note, loaded[0].archived], ["cake", "yearly", false, "2000-02-29", "up", "purple", "circle", "", false], "旧表情映射、生日强制每年、缺失字段补默认（配色按类型、形状为圆形、备注为空、未归档）");
  storage.set("entry/oldann", { id: "oldann", type: "anniversary", icon: "heart", name: "旧纪念日", date: "2020-01-01", repeat: "yearly", timing: "down", color: "blue" });
  const withDown = (await m.loadEntries()).find((x) => x.id === "oldann");
  eq([withDown.timing, withDown.color], ["down", "blue"], "旧数据已有 timing=down、color=blue 时保留");
  storage.set("entry/badcolor", { id: "badcolor", type: "countdown", icon: "clock", name: "坏配色", date: "2020-01-01", repeat: "none", color: "neon" });
  eq((await m.loadEntries()).find((x) => x.id === "badcolor").color, "green", "未知配色回退按类型默认色");
  eq([m.defaultColor("anniversary"), m.defaultColor("countdown"), m.defaultColor("birthday")], ["orange", "green", "purple"], "三种类型的默认配色保持不变");
  eq(m.newEntry("anniversary", 1).color, "orange", "新建纪念日默认橙色");
  eq(m.ENTRY_COLORS.length, 10, "提供 10 种可选配色（8 彩色 + 黑 + 白）");
  eq(m.ENTRY_COLORS.join(","), "blue,indigo,purple,pink,red,orange,green,teal,black,white", "可选配色按相邻色相排序，黑白置于末尾");
  storage.set("entry/teal", { id: "teal", type: "countdown", icon: "clock", name: "青色", date: "2020-01-01", repeat: "none", color: "teal" });
  eq((await m.loadEntries()).find((x) => x.id === "teal").color, "teal", "新配色 teal 保存后保留");
  eq([m.normalizeColor("red", "countdown"), m.normalizeColor("indigo", "birthday")], ["red", "indigo"], "新配色 red / indigo 被识别");
  storage.set("entry/badann", { id: "badann", type: "anniversary", icon: "heart", name: "坏数据", date: "2020-01-01", repeat: "yearly", timing: "sideways" });
  eq((await m.loadEntries()).find((x) => x.id === "badann").timing, "up", "未知 timing 回退正计时");
  storage.set("entry/nonrepeat", { id: "nonrepeat", type: "anniversary", icon: "heart", name: "不重复", date: "2020-01-01", repeat: "none", timing: "down" });
  eq((await m.loadEntries()).find((x) => x.id === "nonrepeat").timing, "up", "不重复纪念日的历史倒计时标记迁移为正计时");
  storage.set("entry/round", { id: "round", type: "countdown", icon: "clock", name: "方形", date: "2020-01-01", repeat: "none", shape: "rounded" });
  eq((await m.loadEntries()).find((x) => x.id === "round").shape, "rounded", "已有 shape=rounded 时保留");
  storage.set("entry/badshape", { id: "badshape", type: "birthday", icon: "gift", name: "坏形状", date: "2000-01-01", shape: "triangle" });
  eq((await m.loadEntries()).find((x) => x.id === "badshape").shape, "circle", "未知形状回退圆形");
  eq([m.normalizeShape(undefined), m.normalizeShape("rounded"), m.normalizeShape("circle"), m.normalizeShape("x")], ["circle", "rounded", "circle", "circle"], "normalizeShape 兜底规则");
  eq(m.newEntry("countdown", 1).shape, "circle", "新建默认圆形");
  eq([m.newEntry("countdown", 1).note, m.newEntry("countdown", 1).archived], ["", false], "新建默认无备注、未归档");
  storage.set("entry/arch", { id: "arch", type: "countdown", icon: "clock", name: "归档项", date: "2024-01-01", repeat: "none", archived: true, note: "旧备注" });
  const arch = (await m.loadEntries()).find((x) => x.id === "arch");
  eq([arch.archived, arch.note], [true, "旧备注"], "归档与备注保存后保留");
  storage.set("entry/badnote", { id: "badnote", type: "birthday", icon: "gift", name: "坏备注", date: "2000-01-01", note: 123, archived: "yes" });
  const badnote = (await m.loadEntries()).find((x) => x.id === "badnote");
  eq([badnote.note, badnote.archived], ["", false], "非法备注与归档值回退为空与未归档");
  storage.set("entry/badgep", { id: "badgep", type: "birthday", icon: "gift", name: "徽章", date: "2000-01-01", badge: "silver" });
  eq((await m.loadEntries()).find((x) => x.id === "badgep").badge, "silver", "徽章配色 silver 保存后保留");
  storage.set("entry/badbadge", { id: "badbadge", type: "birthday", icon: "gift", name: "坏徽章", date: "2000-01-01", badge: "golden" });
  eq((await m.loadEntries()).find((x) => x.id === "badbadge").badge, "porcelain", "未知徽章配色回退白瓷");
  eq(m.BADGE_TONES.join(","), "porcelain,gold,silver,peach", "徽章可选四色且白瓷排第一");
  {
    const mk = (date) => ({ id: "a", type: "anniversary", icon: "heart", name: "纪念", date, repeat: "yearly", timing: "up", badge: "porcelain" });
    eq(m.anniversaryYearsOf(mk("2020-05-01"), new Date(2026, 4, 1)), 6, "纪念日当天算已满 6 周年");
    eq(m.anniversaryYearsOf(mk("2020-05-01"), new Date(2026, 3, 30)), 5, "未到周年当天算已满 5 周年");
    eq(m.anniversaryYearsOf(mk("2026-05-01"), new Date(2026, 3, 30)), null, "起始日未到不显示周年徽章");
    eq(m.anniversaryYearsOf(mk("2026-05-01"), new Date(2026, 4, 1)), null, "未满一年不显示周年徽章");
    eq(m.anniversaryYearsOf({ ...mk("2020-05-01"), type: "birthday" }, new Date(2026, 4, 1)), null, "非纪念日不返回周年数");
  }
  eq(m.normalizeBadge("porcelain"), "porcelain", "白瓷徽章可保留");
  eq([m.normalizeBadge(undefined), m.normalizeBadge("peach"), m.normalizeBadge("x")], ["porcelain", "peach", "porcelain"], "normalizeBadge 兜底规则");
  eq(m.newEntry("birthday", 1).badge, "porcelain", "新建默认白瓷徽章");
  {
    const n = m.normalizeEntry({ id: "imp", type: "anniversary", icon: "heart", name: "导入", date: "2020-05-01", repeat: "yearly", badge: "nope" });
    eq([n?.badge, n?.repeat, n?.timing], ["porcelain", "yearly", "up"], "导入条目校验并补默认值");
    eq(m.normalizeEntry({ id: "x", name: "缺类型", date: "2020-01-01" }), null, "导入无效条目返回 null");
    eq(m.normalizeEntry(null), null, "导入非对象返回 null");
  }

  // “接下来”面板与全部列表的条目筛选、排序
  {
    const today = T(2026, 12, 18);
    const full = (id, type, date, extra = {}) => ({
      id, type, icon: "heart", color: "blue", shape: "circle", name: id, note: "", date,
      repeat: type === "birthday" ? "yearly" : "none", timing: "up", pinned: false, archived: false,
      badge: "porcelain", order: 0, createdAt: 0, ...extra,
    });
    const list = [
      full("past", "countdown", "2026-12-01"),
      full("b", "countdown", "2026-12-25", { order: 1 }),
      full("a", "birthday", "1990-12-20"),
      full("pin", "countdown", "2027-06-01", { pinned: true, order: 9 }),
      full("arch", "countdown", "2026-12-19", { archived: true }),
      full("today", "anniversary", "2026-12-18"),
      full("ann", "anniversary", "2020-05-01", { repeat: "yearly", timing: "down" }), // 倒计时模式，距下一次周年 134 天
    ];
    eq(m.upcomingEntries(list, today).map((x) => x.entry.id), ["pin", "today", "a", "b", "ann"], "面板条目：排除归档与已过，置顶优先再按临近，含倒计时纪念日");
    eq(m.upcomingEntries(list, today, 3).map((x) => x.entry.id), ["pin", "today", "a"], "面板最多 3 条");
    eq(m.sortedActiveEntries(list, today).map((x) => x.entry.id), ["pin", "today", "a", "b", "ann", "past"], "全部列表含已过，顺序同主页");
    eq(m.upcomingEntries([full("x", "countdown", "2026-01-01")], today), [], "只有已过条目时面板为空");
    // 排序方式：时间倒序 / 自定义（置顶始终独立成组）/ 面板跟随
    eq(m.sortedActiveEntries(list, today, "timeDesc").map((x) => x.entry.id), ["pin", "past", "ann", "b", "a", "today"], "时间倒序：组内顺序反向，置顶仍最前");
    eq(
      m.sortedActiveEntries(list, today, "custom", ["past", "ann", "a", "b", "today", "pin"]).map((x) => x.entry.id),
      ["pin", "past", "ann", "a", "b", "today"],
      "自定义排序：置顶项与非置顶不混排，组内按保存顺序",
    );
    eq(
      m.sortedActiveEntries(list, today, "custom", []).map((x) => x.entry.id),
      ["pin", "past", "a", "today", "ann", "b"],
      "未保存自定义顺序时退回创建顺序，置顶仍最前",
    );
    eq(m.upcomingEntries(list, today, undefined, "timeDesc").map((x) => x.entry.id), ["pin", "ann", "b", "a", "today"], "接下来面板跟随时间倒序");
    eq(m.upcomingEntries(list, today, 3, "timeDesc").map((x) => x.entry.id), ["pin", "ann", "b"], "面板倒序后仍最多 3 条");
    eq(
      m.upcomingEntries(list, today, undefined, "custom", ["b", "ann", "pin", "today", "a"]).map((x) => x.entry.id),
      ["pin", "b", "ann", "today", "a"],
      "接下来面板跟随自定义顺序（置顶在前）",
    );
    eq(
      Array.from(m.effectiveCustomOrder(list, ["gone", "a"])),
      ["a", "past", "arch", "today", "ann", "b", "pin"],
      "自定义顺序规整：丢弃失效 id，新条目按创建顺序补在末尾",
    );
    eq(Array.from(m.mergeCustomOrder(["a", "b", "c", "d", "e"], ["c", "a", "e"])), ["c", "b", "a", "d", "e"], "可见条目新顺序合回完整顺序：隐藏条目保持原位");
    eq(Array.from(m.mergeCustomOrder(["a", "b"], ["a", "b"])), ["a", "b"], "顺序未变时合并结果不变");
    eq(m.SORT_MODES.join(","), "custom,timeAsc,timeDesc", "三种排序方式");
  }

  // saveEntry 对宿主瞬时写入失败的幂等重试
  const restoreSleep = m.__setWriteSleep(async () => {});
  const sample = { id: "r", type: "countdown", icon: "clock", name: "重试", date: "2030-01-01", repeat: "none", color: "green", shape: "circle", note: "", pinned: false, archived: false, order: 1, createdAt: 1 };
  // 瞬时失败一次后成功：应写入且只调用 2 次
  {
    let calls = 0;
    const box = new Map();
    globalThis.nt.storage = {
      keys: async () => [...box.keys()],
      get: async (k) => box.get(k),
      set: async (k, v) => { calls++; if (calls === 1) { const e = new Error("conflict"); e.code = "conflict"; throw e; } box.set(k, v); },
      remove: async (k) => void box.delete(k),
    };
    await m.saveEntry(sample);
    eq([box.has("entry/r"), calls], [true, 2], "瞬时 conflict 失败后重试成功并写入，只多写一次");
  }
  // 无 code 的偶发抛错也应重试
  {
    let calls = 0;
    globalThis.nt.storage = {
      keys: async () => [], get: async () => undefined, remove: async () => {},
      set: async () => { calls++; if (calls <= 2) throw new Error("temporarily unavailable"); },
    };
    await m.saveEntry(sample);
    eq(calls, 3, "无 code 的偶发失败重试到第三次成功");
  }
  // 持续失败：重试耗尽后抛出，不吞错
  {
    let calls = 0;
    globalThis.nt.storage = {
      keys: async () => [], get: async () => undefined, remove: async () => {},
      set: async () => { calls++; const e = new Error("too_fast"); e.code = "too_fast"; throw e; },
    };
    let threw = false;
    try { await m.saveEntry(sample); } catch { threw = true; }
    eq([threw, calls], [true, 3], "持续 too_fast 失败在 3 次后抛出，不无限重试");
  }
  // 非瞬时错误：立即抛出，不重试
  {
    let calls = 0;
    globalThis.nt.storage = {
      keys: async () => [], get: async () => undefined, remove: async () => {},
      set: async () => { calls++; const e = new Error("forbidden"); e.code = "forbidden"; throw e; },
    };
    let threw = false;
    try { await m.saveEntry(sample); } catch { threw = true; }
    eq([threw, calls], [true, 1], "forbidden 等非瞬时错误立即抛出，不重试");
  }
  // 编辑以打开时的记录为共同基准，只写用户真正改过的内容。
  {
    const base = m.normalizeEntry({ ...sample, remind: [0, 3] });
    const draft = { ...base, name: "我的名称", remind: [...base.remind] };
    const external = { ...base, note: "别处的备注", remind: [7], archived: true, pinned: true, order: 8 };
    let latest;
    let writes;
    let prompts;
    const reset = (entry) => { latest = entry; writes = 0; prompts = []; };
    const decide = (answer) => async (fields) => { prompts.push(fields); return answer; };
    const store = async (key, value) => { writes++; latest = value; };
    globalThis.nt.storage = { get: async () => latest, set: store };

    reset(external);
    let result = await m.saveEditedEntry(base, draft, decide(false));
    eq([result.status, latest.name, latest.note, latest.remind, latest.archived, latest.pinned, latest.order, writes, prompts],
       ["saved", draft.name, external.note, [7], true, true, 8, 1, []], "编辑合并保留未改的外部备注、提醒、归档、置顶与排序");

    reset(external);
    result = await m.saveEditedEntry(base, base, decide(false));
    eq([result.status, result.entry.note, writes, prompts], ["saved", external.note, 0, []], "未改表单不写旧值，只返回最新条目");

    reset({ ...external, name: draft.name });
    result = await m.saveEditedEntry(base, draft, decide(false));
    eq([result.status, writes, prompts], ["saved", 0, []], "两端修改为相同值时无需确认或重复写入");

    const conflicting = { ...external, name: "外部名称" };
    reset(conflicting);
    result = await m.saveEditedEntry(base, draft, decide(false));
    eq([result.status, latest.name, writes, prompts], ["cancelled", conflicting.name, 0, [["name"]]], "同字段冲突取消时不写入");

    reset(conflicting);
    result = await m.saveEditedEntry(base, draft, async (fields) => {
      prompts.push(fields);
      latest = { ...latest, note: "确认期间的新备注" };
      return true;
    });
    eq([result.status, latest.name, latest.note, latest.archived, writes, prompts],
       ["saved", draft.name, "确认期间的新备注", true, 1, [["name"]]], "确认仅覆盖冲突，仍合并确认期间的其他修改");

    reset(conflicting);
    result = await m.saveEditedEntry(base, draft, async (fields) => {
      prompts.push(fields);
      if (prompts.length !== 1) return false;
      latest = { ...latest, name: "确认期间的新名称" };
      return true;
    });
    eq([result.status, latest.name, writes, prompts],
       ["cancelled", "确认期间的新名称", 0, [["name"], ["name"]]], "同一冲突字段再次变化需要重新确认");

    reset({ ...base, repeat: "yearly" });
    result = await m.saveEditedEntry(base, { ...base, date: "2031-02-03" }, decide(false));
    eq([result.status, writes, prompts], ["cancelled", 0, [["schedule"]]], "相关日程字段按组检测冲突");

    reset(undefined);
    result = await m.saveEditedEntry(base, draft, decide(true));
    eq([result.status, writes, prompts], ["missing", 0, []], "保存前已删的条目不复活");

    reset(conflicting);
    result = await m.saveEditedEntry(base, draft, async () => { latest = undefined; return true; });
    eq([result.status, writes], ["missing", 0], "冲突确认期间已删的条目不复活");

    reset(base);
    globalThis.nt.storage.set = async () => {
      writes++;
      latest = undefined;
      throw Object.assign(new Error("conflict"), { code: "conflict" });
    };
    result = await m.saveEditedEntry(base, draft, decide(true));
    eq([result.status, writes, prompts], ["missing", 1, []], "宿主写入失败后的重试先重读，绝不将已知删除写回");
  }
  restoreSleep();
  globalThis.nt.storage = original;

  // 农历换算与农历生日 / 纪念日
  if (lunar) {
    const l = lunar.solarToLunar(new Date(2026, 11, 18));
    eq([l.year, l.month, l.day, l.leap], [2026, 11, 10, false], "公历 2026-12-18 对应农历冬月初十");
    const s = lunar.lunarToSolar(2026, 11, 10, false);
    eq([s.getFullYear(), s.getMonth(), s.getDate()], [2026, 11, 18], "农历冬月初十 -> 公历 2026-12-18");
    const cny = lunar.solarToLunar(new Date(2026, 1, 17));
    eq([cny.year, cny.month, cny.day], [2026, 1, 1], "2026 春节为正月初一");
    eq([lunar.lunarLeapMonth(2025), lunar.lunarDaysOf(2025, 6, true)], [6, 29], "2025 闰六月 29 天");
    eq(lunar.lunarToSolar(2026, 6, 1, true), null, "2026 无闰六月，闰月换算返回 null");

    const mkLunar = (type, lunarDate, solar) => ({
      ...m.newEntry(type, 1),
      id: "lu" + type,
      name: "农历条目",
      date: m.dateStr(solar),
      lunar: lunarDate,
    });
    const baseB = lunar.lunarToSolar(1990, 8, 15, false);
    const b = mkLunar("birthday", { month: 8, day: 15, leap: false }, baseB);
    const occ2026 = lunar.lunarToSolar(2026, 8, 15, false);
    eq(m.displayOf(b, m.addDays(occ2026, -1)).number, "1", "农历生日前一天显示还有 1 天");
    eq(m.displayOf(b, occ2026).captionKey, "today", "农历生日当天显示就是今天");
    eq(m.ageOf(b, occ2026), 36, "农历生日当周岁按农历年计");
    eq(m.ageOf(b, m.addDays(occ2026, -1)), 35, "农历生日前一天仍为上一岁");
    eq(m.nextAgeOf(b, m.addDays(occ2026, -1)), 36, "农历生日前一天将满的周岁");
    eq(m.nextAgeOf(b, occ2026), 36, "农历生日当天将满的周岁等于当前岁");

    // 闰月出生：该年没有闰月时按平月过
    const baseLeap = lunar.lunarToSolar(2025, 6, 1, true);
    const bl = mkLunar("birthday", { month: 6, day: 1, leap: true }, baseLeap);
    const plain2026 = lunar.lunarToSolar(2026, 6, 1, false);
    eq(m.displayOf(bl, m.addDays(plain2026, -1)).number, "1", "闰月生日在无闰月年份按平月计");
    eq(m.ageOf(bl, plain2026), 1, "闰月生日按农历年计周岁");

    // 小月三十按该月最后一天（廿九）
    const y = 2026;
    let smallMonth = 0;
    for (let mo = 1; mo <= 12; mo++) if (lunar.lunarDaysOf(y, mo, false) === 29) { smallMonth = mo; break; }
    const baseSmall = lunar.lunarToSolar(2000, smallMonth, 29, false);
    const bs = mkLunar("birthday", { month: smallMonth, day: 30, leap: false }, baseSmall);
    const occSmall = m.displayOf(bs, new Date(y, 0, 1));
    const expectSmall = lunar.lunarToSolar(y, smallMonth, 29, false);
    eq(occSmall.target.getTime(), expectSmall.getTime(), "农历三十在小月落到廿九");

    const baseA = lunar.lunarToSolar(2020, 5, 1, false);
    const a = mkLunar("anniversary", { month: 5, day: 1, leap: false }, baseA);
    const occA = lunar.lunarToSolar(2026, 5, 1, false);
    eq(m.anniversaryYearsOf(a, occA), 6, "农历纪念日周年数按农历年计");
    eq(m.anniversaryYearsOf(a, m.addDays(occA, -1)), 5, "农历纪念日前一天仍为上一周年");
    const nextA = m.nextAnniversaryOf(a, m.addDays(occA, -1));
    eq([nextA.years, nextA.days], [6, 1], "农历纪念日下一次周年");
    eq(m.cardDisplayOf({ ...a, timing: "down" }, m.addDays(occA, -1)).captionKey, "toYears", "农历纪念日倒计时模式");
  }

  // 文案键必须真实存在：曾被注释误吞导致详情页出现「previewUntil」
  if (i18n) {
    const prevContext = globalThis.nt.context;
    globalThis.nt.context = { language: "zh" };
    eq(i18n.previewText("Until", 5), "还有 5 天", "中文实时摘要：还有 N 天");
    eq(i18n.previewText("Until", 1), "还有 1 天", "中文实时摘要：单数");
    eq(i18n.previewText("Since", 3), "已经 3 天", "中文实时摘要：已经 N 天");
    eq(i18n.previewText("Passed", 8), "已过 8 天", "中文实时摘要：已过 N 天");
    eq(i18n.t("panelStyleList"), "列表", "设置页样式名：列表");
    eq(i18n.t("panelStylePills"), "胶囊", "设置页样式名：胶囊");
    eq(i18n.t("panelHeader"), "显示标题栏", "设置页标题栏开关名");
    eq(i18n.t("panelAllAria", { n: 5 }), "查看全部 5 个日子", "隐藏标题后的箭头入口带总数读屏标签");
    if (entryDate) {
      const lunarBirth = {
        ...m.newEntry("birthday", 1),
        date: "1995-03-16",
        lunar: { month: 2, day: 16, leap: false },
      };
      eq(entryDate.entryDateLabel(lunarBirth), "农历 1995年二月十六", "置顶卡片农历日期带年份");
      eq(entryDate.entryDateLabel(lunarLeap), "农历 闰六月初一", "农历只显示闰月和日期");
      eq(entryDate.entryDateLabel(leapDay), "2月29日", "公历不显示占位年");
      eq(entryDate.entryDateLabel({ ...m.newEntry("countdown", 1), date: "2027-01-01" }), "2027年1月1日", "公历条目日期展示");
    }
    eq(i18n.t("lunarYearOption", { y: 2026 }), "2026年", "农历年份滚轮不带干支");
    eq(i18n.t("startDayOne"), "起始日算作第 1 天", "表单起始日开关文案");
    eq([i18n.solarYearOption(2026), i18n.solarMonthOption(12), i18n.solarDayOption(8)], ["2026年", "12月", "8日"], "公历滚轮选项中文");
    if (zodiac) {
      const z = (mo, d) => zodiac.zodiacOf(T(2026, mo, d)).id;
      eq(
        [zodiac.zodiacOf(T(2026, 1, 19)).id, z(1, 20), z(2, 18), z(2, 19), z(3, 20), z(3, 21)],
        ["capricorn", "aquarius", "aquarius", "pisces", "pisces", "aries"],
        "星座跨年与水瓶/双鱼/白羊边界",
      );
      eq([z(4, 19), z(4, 20), z(12, 21), z(12, 22), z(12, 31)], ["aries", "taurus", "sagittarius", "capricorn", "capricorn"], "星座其余边界");
      eq(zodiac.zodiacOf(T(2024, 2, 29)).id, "pisces", "2 月 29 日生日为双鱼座");
      eq([zodiac.ZODIACS.length, new Set(zodiac.ZODIACS.map((x) => x.id)).size], [12, 12], "十二星座且 id 唯一");
      eq(zodiac.ZODIACS.every((x) => /^#[0-9A-F]{6}$/i.test(x.color)), true, "星座主色为 6 位十六进制");
      eq(zodiac.zodiacName(zodiac.ZODIACS[1]), "双鱼座", "星座中文名");
    }
    globalThis.nt.context = { language: "en" };
    eq(i18n.previewText("Until", 5), "5 days left", "英文实时摘要：N days left");
    eq(i18n.previewText("Until", 1), "1 day left", "英文实时摘要：1 day left");
    eq(i18n.t("badgeTitle"), "Badges", "设置页徽章小标题");
    eq([i18n.solarYearOption(2026), i18n.solarMonthOption(12), i18n.solarDayOption(8)], ["2026", "Dec", "8"], "公历滚轮选项英文");
    eq(i18n.t("lunarYearOption", { y: 2027 }), "2027", "农历年份滚轮英文不带干支");
    if (zodiac) eq(zodiac.zodiacName(zodiac.ZODIACS[1]), "Pisces", "星座英文名");
    globalThis.nt.context = prevContext;
  }

  const total = pass + fail;
  console.log(`\n结果: ${total} 项, ${pass} 通过, ${fail} 失败`);
  return fail === 0;
}
