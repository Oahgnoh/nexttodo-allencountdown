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
  const ok = (v, label) => eq(Boolean(v), true, label);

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
    const lines = (card) => (card ? card.text.split("\n") : null);

    // 1) 单条：倒数日未到 / 就是今天 / 累计与周年
    eq(lines(build([mk()], today)), ["跨年旅行 · 还有 3 天"], "倒数日生成一行卡片");
    eq(lines(build([mk({ date: "2024-12-22" })], today)), ["跨年旅行 · 就是今天"], "当天显示就是今天");
    eq(
      lines(build([mk({ type: "anniversary", date: "2024-09-15", repeat: "none" })], today)),
      ["跨年旅行 · 已经 98 天"],
      "非每年重复纪念日显示累计天数",
    );
    eq(
      lines(build([mk({ type: "anniversary", date: "2023-12-22", repeat: "yearly" })], today)),
      ["跨年旅行 · 第 1 周年"],
      "年度纪念日周年当天显示第 N 周年",
    );
    eq(
      lines(build([mk({ type: "anniversary", date: "2024-12-21", repeat: "none", startDayOne: true })], today)),
      ["跨年旅行 · 已经 2 天"],
      "起始日算第 1 天在卡片上生效",
    );

    // 2) 按主页排序取前三条，置顶优先
    const e1 = mk({ id: "a", name: "近的", date: "2024-12-23", order: 1 });
    const e2 = mk({ id: "b", name: "置顶远的", date: "2025-01-10", pinned: true, order: 2 });
    const e3 = mk({ id: "c", name: "更近的", date: "2024-12-24", order: 3 });
    const e4 = mk({ id: "d", name: "第四条", date: "2024-12-25", order: 4 });
    eq(
      lines(build([e1, e2, e3, e4], today)),
      ["置顶远的 · 还有 19 天", "近的 · 还有 1 天", "更近的 · 还有 2 天"],
      "置顶优先且只取前三条",
    );
    eq(
      lines(build([e1, e2, e3, e4], today, "timeDesc")),
      ["置顶远的 · 还有 19 天", "第四条 · 还有 3 天", "更近的 · 还有 2 天"],
      "时间倒序时卡片跟随排序",
    );
    eq(
      lines(build([e1, e2, e3, e4], today, "custom", ["c", "a", "d", "b"])),
      ["置顶远的 · 还有 19 天", "更近的 · 还有 2 天", "近的 · 还有 1 天"],
      "自定义排序时卡片跟随顺序且置顶分组不混排",
    );

    // 3) 左上角不显示「倒数纪念日」：title 用第一条日子名，html 只画三条无标题行
    const card = build([e1, e2, e3, e4], today);
    eq(card.title, "置顶远的", "title 为第一条日子名而非插件名");
    ok(!card.title.includes("倒数纪念日"), "title 不含「倒数纪念日」");
    ok(!card.text.includes("倒数纪念日"), "正文不含「倒数纪念日」");
    ok(typeof card.html === "string" && !card.html.includes("倒数纪念日"), "自绘 HTML 不含插件标题");
    eq((card.html.match(/line-height:1\.5/g) || []).length, 3, "HTML 只画三行日子");
    eq(card.value, undefined, "不设大字 value，避免占用三条列表空间");

    // 4) 归档 / 已过 / 空列表
    eq(lines(build([mk({ date: "2024-12-20" })], today)), ["跨年旅行 · 已经 2 天"], "只剩已过日子时显示累计");
    eq(build([mk({ archived: true })], today), null, "归档条目不发布卡片");
    eq(build([], today), null, "无条目时返回 null");

    // 5) 字段长度上限保护与 HTML 转义
    const long = build([mk({ name: "很长的名字".repeat(60) })], today);
    eq([[...long.title].length <= 20, [...long.text].length <= 200], [true, true], "超长文本被截断到宿主字段上限内");
    const special = build([mk({ name: "A<b>&\"C" })], today);
    ok(special.html.includes("A&lt;b&gt;&amp;&quot;C"), "自绘 HTML 转义特殊字符");

    // 6) 英文文案与单复数
    globalThis.nt.context = { language: "en" };
    eq(lines(build([mk()], today)), ["跨年旅行 · 3 days left"], "英文卡片文案");
    eq(lines(build([mk({ date: "2024-12-23" })], today)), ["跨年旅行 · 1 day left"], "英文剩余 1 天单数");
    eq(lines(build([mk({ date: "2024-12-22" })], today)), ["跨年旅行 · Today"], "英文当天文案");
    eq(
      lines(build([mk({ type: "anniversary", date: "2023-12-22", repeat: "yearly" })], today)),
      ["跨年旅行 · Year 1"],
      "英文周年文案",
    );
    eq(lines(build([mk({ type: "anniversary", date: "2024-12-21" })], today)), ["跨年旅行 · 1 day"], "英文累计天数单数");
    eq(i18n.t("cardStatusOn", { text: "A\nB" }), "Card:\nA\nB", "设置页卡片状态含多行内容");
  } finally {
    globalThis.nt.context = prevContext;
  }

  const total = pass + fail;
  console.log(`\n卡片测试: ${total} 项, ${pass} 通过, ${fail} 失败`);
  return fail === 0;
}
