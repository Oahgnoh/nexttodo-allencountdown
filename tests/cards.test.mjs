/** 插件卡片内容生成与差量同步的单元测试（纯函数，不依赖浏览器）。 */
import { readFileSync } from "node:fs";

export default async function runCardTests(m, cards, i18n) {
  let pass = 0;
  let fail = 0;
  const eq = (a, e, label) => {
    // 旧断言只校验 title/value/text；自绘卡片额外带 html，这里按期望值是否含 html 决定是否剥离
    const expectHtml = e && typeof e === "object" && "html" in e;
    const got = a && typeof a === "object" && "html" in a && !expectHtml
      ? Object.fromEntries(Object.entries(a).filter(([k]) => k !== "html"))
      : a;
    if (JSON.stringify(got) === JSON.stringify(e)) pass++;
    else {
      fail++;
      console.log(`FAIL ${label}: got ${JSON.stringify(got)} expect ${JSON.stringify(e)}`);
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

    // 1) 倒数日未到：完整日期（含星期），无备注无重复时回退单行
    eq(build([mk()], today), { title: "跨年旅行 · 距目标日", value: "3天", text: "2024年12月25日 周三" }, "倒数日生成完整日期卡片");
    eq(build([mk({ date: "2024-12-23" })], today), { title: "跨年旅行 · 距目标日", value: "1天", text: "2024年12月23日 周一" }, "剩余 1 天");

    // 2) 有备注：第 2 行优先显示备注，多行与多余空白压平为单行
    eq(
      build([mk({ note: "机票已订好，酒店待确认" })], today),
      { title: "跨年旅行 · 距目标日", value: "3天", text: "2024年12月25日 周三\n机票已订好，酒店待确认" },
      "有备注时第 2 行显示备注",
    );
    eq(
      build([mk({ note: "机票已订好\n  酒店待确认" })], today).text,
      "2024年12月25日 周三\n机票已订好 酒店待确认",
      "备注中的换行与多余空白被压平",
    );

    // 3) 没填备注：第 2 行回退到重复周期
    eq(
      build([mk({ repeat: "yearly" })], today).text,
      "2024年12月25日 周三\n每年",
      "无备注时回退到重复周期",
    );
    eq(
      build([mk({ type: "birthday", date: "2024-12-25" })], today).text,
      "2024年12月25日 周三\n每年",
      "生日无备注时回退到每年",
    );
    eq(
      build([mk({ type: "birthday", date: "2024-12-25", note: "记得订蛋糕" })], today).text,
      "2024年12月25日 周三\n记得订蛋糕",
      "生日备注优先于重复周期",
    );

    // 4) 农历：第 1 行农历 + 对应公历，第 2 行备注优先、无备注回退农历重复
    const lunarBirthday = (note = "") => mk({
      type: "birthday",
      name: "妈妈的生日",
      date: "2025-01-09",
      lunar: { month: 12, day: 10, leap: false },
      note,
    });
    eq(
      build([lunarBirthday("记得提前订蛋糕")], today),
      { title: "妈妈的生日 · 距生日", value: "18天", text: "农历腊月初十 · 1月9日\n记得提前订蛋糕" },
      "农历生日显示农历与公历并优先备注",
    );
    eq(
      build([lunarBirthday()], today).text,
      "农历腊月初十 · 1月9日\n每年（农历）",
      "农历生日无备注时回退到农历重复",
    );

    // 5) 就是今天：大字留空，下方仍是完整日期
    eq(build([mk({ date: "2024-12-22" })], today), { title: "跨年旅行 · 就是今天", text: "2024年12月22日 周日" }, "当天显示就是今天");

    // 6) 纪念日累计与周年
    eq(
      build([mk({ type: "anniversary", date: "2024-09-15", repeat: "none" })], today),
      { title: "跨年旅行 · 累计", value: "98天", text: "2024年9月15日 周日" },
      "非每年重复纪念日显示累计天数与完整日期",
    );
    eq(
      build([mk({ type: "anniversary", date: "2023-12-22", repeat: "yearly", note: "一起走过的第一年" })], today),
      { title: "跨年旅行 · 已经", value: "366天", text: "2023年12月22日 周五 · 第 1 周年\n一起走过的第一年" },
      "年度纪念日周年当天显示第 N 周年与备注",
    );
    eq(
      build([mk({ type: "anniversary", date: "2023-12-22", repeat: "yearly" })], today).text,
      "2023年12月22日 周五 · 第 1 周年\n每年（周年）",
      "周年当天无备注时回退到周年重复",
    );
    eq(
      build([mk({ type: "anniversary", date: "2024-12-21", repeat: "none", startDayOne: true })], today),
      { title: "跨年旅行 · 累计", value: "2天", text: "2024年12月21日 周六" },
      "起始日算第 1 天在卡片上生效",
    );
    eq(
      build([mk({ type: "anniversary", timing: "down", repeat: "yearly", date: "2023-12-25" })], today).title,
      "跨年旅行 · 距 1 周年",
      "纪念日倒计时胶囊显示距 N 周年",
    );
    eq(
      build([mk({ type: "anniversary", timing: "down", repeat: "yearly", date: "2030-01-01" })], today).title,
      "跨年旅行 · 距起始日",
      "起始日未到胶囊显示距起始日",
    );

    // 7) 只取主页排序后的第一条：置顶优先、跟随排序方式
    const a = mk({ id: "a", name: "近的", date: "2024-12-23", order: 1 });
    const b = mk({ id: "b", name: "置顶远的", date: "2025-01-10", pinned: true, order: 2 });
    eq(build([a, b], today).title, "置顶远的 · 距目标日", "置顶条目优先成为最近日子");
    eq(build([a, b], today).text, "2025年1月10日 周五", "置顶条目日期不带名字");
    eq(build([mk({ id: "x", name: "甲", date: "2024-12-23" }), mk({ id: "y", name: "乙", date: "2024-12-24" })], today, "timeDesc").title, "乙 · 距目标日", "时间倒序时卡片跟随排序");
    eq(build([mk({ id: "x", name: "甲", date: "2024-12-23" }), mk({ id: "y", name: "乙", date: "2024-12-24" })], today, "custom", ["y", "x"]).title, "乙 · 距目标日", "自定义排序时卡片跟随顺序");

    // 8) 无即将到来的日子 / 归档 / 已过
    eq(build([mk({ date: "2024-12-20" })], today), { title: "跨年旅行 · 已过", value: "2天", text: "2024年12月20日 周五" }, "只剩已过日子时显示最近一个累计日子");
    eq(build([mk({ archived: true })], today), null, "归档条目不发布卡片");
    eq(build([], today), null, "无条目时返回 null");

    // 9) 字段长度上限保护：长名字先截断，title 不超过 20 字，text 不超过 200 字
    const long = build([mk({ name: "很长的名字".repeat(60), note: "很长的备注".repeat(100) })], today);
    eq([[...long.title].length <= 20, [...long.value].length <= 12, [...long.text].length <= 200], [true, true, true], "超长文本被截断到宿主字段上限内");
    eq(long.title.endsWith(" · 距目标日"), true, "长名字截断后仍保留语义说明");

    // 9b) 1.6 自绘 html：图标徽章 + 状态色条 + 胶囊 + 颜色类 + 进度环 + 转义 + 体积上限
    const card = build([mk({ note: "机票<a> & 酒店" })], today);
    eq(card.html.startsWith('<div class="dwrap"><div class="dfit"><div class="dcard a-orange">'), true, "自绘卡片自带适应高度的容器查询包裹层与颜色类");
    eq(card.html.includes('</div></div><div class="dsizer" aria-hidden="true"><div class="dcard a-orange">'), true, "自绘卡片另存一份仅供测量自然高度的副本");
    eq((card.html.match(/class="dcard a-orange"/g) || []).length, 2, "自绘卡片可见副本和测量副本各一份");
    eq(card.html.includes("dstripe"), false, "不再使用左侧贯穿色条，改用淡染渐变");
    eq(card.html.includes('<div class="dbadge"><svg viewBox="0 0 24 24"'), true, "含圆形图标徽章与内联 SVG");
    eq(card.html.includes('<span class="dpill">距目标日</span>'), true, "含与主页一致的语义胶囊");
    eq(card.html.includes("机票&lt;a&gt; &amp; 酒店"), true, "备注中的特殊字符被转义");
    eq(card.html.includes("dring"), false, "卡片不含圆形进度环");
    eq([...card.html].length <= 16 * 1024, true, "自绘 html 不超过 16KB");
    eq(build([mk({ date: "2024-12-22" })], today).html.includes('class="dpill"'), false, "当天大字已是「就是今天」，不再重复挂胶囊");
    eq(build([mk({ type: "anniversary", date: "2023-12-22", repeat: "yearly" })], today).html.includes('<span class="dpill">第 1 周年</span>'), true, "累计周年把第 N 周年放进胶囊");
    eq(build([mk({ type: "anniversary", date: "2023-12-22", repeat: "yearly" })], today).html.includes('<div class="dnum"><b>366</b><span>天</span></div>'), true, "累计周年大字显示累计天数而非第 N 周年");
    eq(build([mk({ type: "anniversary", date: "2023-12-22", repeat: "yearly" })], today).html.includes('2023年12月22日 周五 · 第 1 周年'), false, "HTML 日期行不再重复周年（已由胶囊承载）");
    eq(build([mk({ type: "anniversary", timing: "down", date: "2023-12-22", repeat: "yearly" })], today).html.includes('class="dpill"'), false, "周年当天倒计时大字已是第 N 周年，不再挂胶囊");
    eq(build([mk({ type: "anniversary", timing: "down", date: "2023-12-22", repeat: "yearly" })], today).html.includes('<div class="dnum word">第 1 周年</div>'), true, "周年当天倒计时大字显示第 N 周年");
    eq(build([mk({ repeat: "yearly" })], today).html.includes("dring"), false, "重复条目也不显示圆形进度环");
    eq(build([mk({ color: "blue" })], today).html.includes("dcard a-blue"), true, "颜色跟随条目配色");

    // 10) 英文文案
    globalThis.nt.context = { language: "en" };
    eq(
      build([mk({ note: "Flights booked" })], today),
      { title: "跨年旅行 · To target", value: "3 days", text: "Wed, Dec 25, 2024\nFlights booked" },
      "英文卡片文案",
    );
    eq(build([mk({ date: "2024-12-23" })], today).value, "1 day", "英文剩余 1 天单数");
    eq(build([mk({ date: "2024-12-22" })], today), { title: "跨年旅行 · Today", text: "Sun, Dec 22, 2024" }, "英文当天文案");
    eq(build([mk({ repeat: "yearly" })], today).text, "Wed, Dec 25, 2024\nYearly", "英文无备注回退重复周期");
    eq(build([mk({ type: "anniversary", date: "2023-12-22", repeat: "yearly" })], today).text, "Fri, Dec 22, 2023 · Year 1\nYearly (anniversary)", "英文周年文案");
    eq(build([mk({ type: "anniversary", date: "2023-12-22", repeat: "yearly" })], today).html.includes('<span class="dpill">Year 1</span>'), true, "英文累计周年胶囊");
    eq(build([mk({ type: "anniversary", date: "2024-12-21" })], today).value, "1 day", "英文累计天数单数");
    eq(i18n.t("cardEntryLabel", { n: 3 }), "Card 3 · Day shown", "设置页卡片选择行文案");

    // 11) 指定展示某条日子：优先于主页排序；失效（删除 / 归档）回退第一条
    globalThis.nt.context = { language: "zh" };
    const far = mk({ id: "a", name: "远行", date: "2024-12-30" });
    const near = mk({ id: "b", name: "考试", date: "2024-12-24" });
    const pinnedTop = mk({ id: "c", name: "置顶项", date: "2025-01-10", pinned: true });
    const list = [far, near, pinnedTop];
    eq(build(list, today).title, "置顶项 · 距目标日", "默认取主页排序第一条（置顶优先）");
    eq(cards.buildCard(list, today, "timeAsc", [], "a").title, "远行 · 距目标日", "指定日子时展示该条，不受主页排序影响");
    eq(cards.buildCard(list, today, "timeAsc", [], "b").value, "2天", "指定日子的天数按该条计算");
    eq(cards.buildCard(list, today, "timeAsc", [], "gone").title, "置顶项 · 距目标日", "指定条目已删除时回退第一条");
    const archivedList = [far, { ...near, archived: true }];
    eq(cards.buildCard(archivedList, today, "timeAsc", [], "b").title, "远行 · 距目标日", "指定条目已归档时回退第一条");

    // 12) 三张卡片：默认对应置顶第 1/2/3 个日子（不足按顺序补普通日子），标题带序号
    eq(cards.CARD_NAMES, ["card-1", "card-2", "card-3", "card-list"], "发布三张单卡加一张前三项列表卡");
    eq(cards.CARD_SLOTS, 3, "可配置槽位仍为三张单卡");
    eq(cards.CARD_NAMES.slice(cards.CARD_SLOTS), ["card-list"], "仅列表卡不占用可配置槽位");
    const p1 = mk({ id: "p1", name: "置顶一", date: "2025-01-10", pinned: true });
    const p2 = mk({ id: "p2", name: "置顶二", date: "2025-01-20", pinned: true });
    const p3 = mk({ id: "p3", name: "置顶三", date: "2025-01-30", pinned: true });
    const n1 = mk({ id: "n1", name: "普通一", date: "2025-02-10" });
    const auto3 = cards.buildCards([p1, p2, p3, n1], today, "timeAsc", []);
    eq(auto3.map((c) => c.title), ["1 · 置顶一 · 距目标日", "2 · 置顶二 · 距目标日", "3 · 置顶三 · 距目标日"], "三张默认对应置顶第 1/2/3 个日子且标题带序号");
    const fewPinned = cards.buildCards([p1, p2, n1], today, "timeAsc", []);
    eq(fewPinned.map((c) => c.title), ["1 · 置顶一 · 距目标日", "2 · 置顶二 · 距目标日", "3 · 普通一 · 距目标日"], "置顶不足三张时按顺序补普通日子");
    const onlyTwo = cards.buildCards([p1, p2], today, "timeAsc", []);
    eq(onlyTwo.map((c) => c?.title ?? null), ["1 · 置顶一 · 距目标日", "2 · 置顶二 · 距目标日", null], "日子不足三张时靠后槽位撤下");
    eq(cards.buildCards([], today, "timeAsc", []), [null, null, null], "没有条目时三张全部撤下");
    // 每张可单独指定，失效只回退该槽位，不影响其他槽位
    const mixed = cards.buildCards([p1, p2, p3, n1], today, "timeAsc", [], ["n1", "", "gone"]);
    eq(mixed.map((c) => c.title), ["1 · 普通一 · 距目标日", "2 · 置顶二 · 距目标日", "3 · 置顶三 · 距目标日"], "指定条目生效且失效槽位回退自己的默认条目，不影响其他槽位");
    eq(cards.buildCard([p1, p2], today, "timeAsc", [], "", 1, "2 · ").title, "2 · 置顶二 · 距目标日", "序号前缀写入标题且计入 20 字上限");
    eq(cards.buildCard([p1], today, "timeAsc", [], "gone", 2, "3 · "), null, "slot 超出条目数时该卡撤下");

    // 13) 前三项列表卡：按主页排序竖排前三项，随总开关发布、无需单独配置
    const listCard = cards.buildListCard([p1, p2, p3, n1], today, "timeAsc", []);
    eq(listCard.title, "倒数纪念日 · 前三项", "列表卡标题");
    eq(listCard.value, undefined, "列表卡不设单一大字 value");
    eq(listCard.text, "置顶一 · 19天 · 距目标日\n置顶二 · 29天 · 距目标日\n置顶三 · 39天 · 距目标日", "列表卡纯文本取前三项摘要");
    eq(listCard.html.startsWith('<div class="dwrap"><div class="dfit"><div class="lcard">'), true, "列表卡使用适应高度的容器查询包裹层");
    eq(listCard.html.includes('</div></div><div class="dsizer" aria-hidden="true"><div class="lcard">'), true, "列表卡另存一份仅供测量自然高度的副本");
    eq((listCard.html.split('<div class="dsizer"')[0].match(/class="lrow a-/g) || []).length, 3, "列表卡可见副本含三行条目");
    eq((listCard.html.match(/class="lrow a-/g) || []).length, 6, "列表卡测量副本也保留三行，供自动行高测量");
    eq(listCard.html.includes('<span class="lname">置顶一</span>'), true, "列表卡显示名字");
    eq(listCard.html.includes('<span class="lpill">距目标日</span>'), true, "列表卡每行显示语义胶囊");
    eq(listCard.html.includes('<div class="lsub">2025年1月10日 周五</div>'), true, "列表卡每行显示日期副行");
    eq(listCard.html.includes('<div class="lnum"><b>19</b><span>天</span></div>'), true, "列表卡显示天数");
    eq(listCard.html.includes("dring"), false, "列表卡不含圆形进度环");
    eq([...listCard.html].length <= 16 * 1024, true, "列表卡 html 不超过 16KB");
    eq(cards.buildListCard([p1, n1], today, "timeAsc", []).text, "置顶一 · 19天 · 距目标日\n普通一 · 50天 · 距目标日", "不足三项时只显示实际条数");
    eq(cards.buildListCard([], today, "timeAsc", []), null, "没有条目时列表卡撤下");
    eq(cards.buildListCard([mk({ archived: true })], today, "timeAsc", []), null, "归档条目不进列表卡");
    const c1 = mk({ id: "c1", name: "甲", date: "2024-12-25" });
    const c2 = mk({ id: "c2", name: "乙", date: "2024-12-30" });
    eq(cards.buildListCard([c1, c2], today, "custom", ["c2", "c1"]).text.startsWith("乙 · "), true, "自定义排序下列表卡跟随顺序");
    eq(cards.buildListCard([mk({ name: "生日<a>" })], today, "timeAsc", []).html.includes("生日&lt;a&gt;"), true, "列表卡名字中的特殊字符被转义");
    eq(cards.buildListCard([mk({ date: "2024-12-22" })], today, "timeAsc", []).html.includes('<div class="lnum word">就是今天</div>'), true, "列表卡当天显示文字短语");
    eq(cards.buildListCard([mk({ date: "2024-12-22" })], today, "timeAsc", []).html.includes('class="lpill"'), false, "列表卡当天不重复挂胶囊");
    globalThis.nt.context = { language: "en" };
    const enList = cards.buildListCard([p1, p2], today, "timeAsc", []);
    eq(enList.title, "Dates · Top 3", "英文列表卡标题");
    eq(enList.text, "置顶一 · 19 days · To target\n置顶二 · 29 days · To target", "英文列表卡摘要");
    globalThis.nt.context = { language: "zh" };
  } finally {
    globalThis.nt.context = prevContext;
  }

  // 14) 容器查询的两层职责不能合并：外层提供宽度查询和自然行高，内层提供定高宿主所需的高度查询。
  {
    const css = readFileSync(new URL("../cards.css", import.meta.url), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\s+/g, "");
    const block = (selector) => (css.match(new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\{([^}]*)\\}")) || [])[1] || "";
    const wrap = block(".dwrap");
    const fit = block(".dfit");
    const sizer = block(".dsizer");
    eq(wrap.includes("container-type:inline-size") && !wrap.includes("container-type:size"), true, "外层只做宽度查询，不截断自动行高");
    eq(fit.includes("position:absolute") && fit.includes("container-type:size"), true, "可见层铺满容器，供定高小组件做高度查询");
    eq(sizer.includes("visibility:hidden") && sizer.includes("pointer-events:none"), true, "自然高度副本不可见且不拦截交互");
    eq(css.includes("@container(max-height:") && css.includes(".dsub") && css.includes(".lsub"), true, "保留定高小组件的紧凑高度分支");
  }

  const total = pass + fail;
  console.log(`\n卡片测试: ${total} 项, ${pass} 通过, ${fail} 失败`);
  return fail === 0;
}
