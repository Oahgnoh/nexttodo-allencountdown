/** 插件卡片内容生成与差量同步的单元测试（纯函数，不依赖浏览器）。 */
export default async function runCardTests(m, cards, i18n) {
  let pass = 0;
  let fail = 0;
  const eq = (a, e, label) => {
    if (JSON.stringify(a) === JSON.stringify(e)) pass++;
    else {
      fail++;
      console.log(`FAIL ${label}: got ${JSON.stringify(a)} expect ${JSON.stringify(e)}`);
    }
  };

  const prevContext = globalThis.nt.context;
  globalThis.nt.context = { language: "zh" };
  try {
    const mk = (over = {}) => ({
      v: 9,
      id: "e1",
      type: "countdown",
      icon: "heart",
      color: "orange",
      shape: "circle",
      name: "跨年旅行",
      note: "",
      date: "2024-12-25",
      repeat: "none",
      timing: "up",
      startDayOne: false,
      pinned: false,
      archived: false,
      badge: "porcelain",
      lunar: null,
      remind: [0],
      order: 1,
      createdAt: 1,
      ...over,
    });
    const D = (y, mo, d) => new Date(y, mo - 1, d, 0, 0, 0, 0);
    const build = (entries, today, mode = "timeAsc", order = []) => cards.buildCard(entries, today, mode, order);
    const today = D(2024, 12, 22);

    // 1) 倒数日未到
    eq(build([mk()], today), { title: "倒数纪念日", value: "还有 3 天", text: "跨年旅行 · 12月25日" }, "倒数日生成卡片");

    // 2) 就是今天
    eq(build([mk({ date: "2024-12-22" })], today), { title: "倒数纪念日", value: "就是今天", text: "跨年旅行 · 12月22日" }, "当天显示就是今天");

    // 3) 纪念日累计与周年
    eq(
      build([mk({ type: "anniversary", date: "2024-09-15", repeat: "none" })], today),
      { title: "倒数纪念日", value: "已经 98 天", text: "跨年旅行 · 9月15日" },
      "非每年重复纪念日显示累计天数与日期",
    );
    eq(
      build([mk({ type: "anniversary", date: "2023-12-22", repeat: "yearly" })], today),
      { title: "倒数纪念日", value: "已经 366 天", text: "跨年旅行 · 第 1 周年" },
      "年度纪念日周年当天显示第 N 周年",
    );
    eq(
      build([mk({ type: "anniversary", date: "2024-12-21", repeat: "none", startDayOne: true })], today),
      { title: "倒数纪念日", value: "已经 2 天", text: "跨年旅行 · 12月21日" },
      "起始日算第 1 天在卡片上生效",
    );

    // 4) 置顶优先、排序跟随「接下来」面板
    const a = mk({ id: "a", name: "近的", date: "2024-12-23", order: 1 });
    const b = mk({ id: "b", name: "置顶远的", date: "2025-01-10", pinned: true, order: 2 });
    eq(build([a, b], today).text, "置顶远的 · 1月10日", "置顶条目优先成为最近日子");
    eq(build([mk({ id: "x", name: "甲", date: "2024-12-23", order: 1 }), mk({ id: "y", name: "乙", date: "2024-12-24", order: 2 })], today, "timeDesc").text, "乙 · 12月24日", "时间倒序时卡片跟随排序");
    eq(build([mk({ id: "x", name: "甲", date: "2024-12-23" }), mk({ id: "y", name: "乙", date: "2024-12-24" })], today, "custom", ["y", "x"]).text, "乙 · 12月24日", "自定义排序时卡片跟随顺序");

    // 5) 无即将到来的日子 / 归档 / 已过
    eq(build([mk({ date: "2024-12-20" })], today), { title: "倒数纪念日", value: "已经 2 天", text: "跨年旅行 · 12月20日" }, "只剩已过日子时显示最近一个累计日子");
    eq(build([mk({ archived: true })], today), null, "归档条目不发布卡片");
    eq(build([], today), null, "无条目时返回 null");

    // 6) 字段长度上限保护
    const long = build([mk({ name: "很长的名字".repeat(60) })], today);
    eq([[...long.title].length <= 20, [...long.value].length <= 12, [...long.text].length <= 200], [true, true, true], "超长文本被截断到宿主字段上限内");

    // 7) 英文文案
    globalThis.nt.context = { language: "en" };
    eq(build([mk()], today), { title: "Countdown", value: "3 days left", text: "跨年旅行 · Dec 25" }, "英文卡片文案");
    eq(build([mk({ date: "2024-12-23" })], today).value, "1 day left", "英文剩余 1 天单数");
    eq(build([mk({ date: "2024-12-22" })], today).value, "Today", "英文当天文案");
    eq(build([mk({ type: "anniversary", date: "2023-12-22", repeat: "yearly" })], today).text, "跨年旅行 · Year 1", "英文周年文案");
    eq(build([mk({ type: "anniversary", date: "2024-12-21" })], today).value, "1 day", "英文累计天数");
    eq(i18n.t("cardTitle"), "Countdown", "英文卡片标题");
  } finally {
    globalThis.nt.context = prevContext;
  }

  const total = pass + fail;
  console.log(`\n卡片测试: ${total} 项, ${pass} 通过, ${fail} 失败`);
  return fail === 0;
}
