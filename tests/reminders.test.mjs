/** 日期提醒排程、差量同步与通知 id 解析的单元测试（纯函数，不依赖浏览器）。 */
export default async function runReminderTests(m, r, i18n, lunar, prefs) {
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
      v: 8,
      id: "e1",
      type: "birthday",
      icon: "gift",
      color: "purple",
      shape: "circle",
      name: "妈妈生日",
      note: "",
      date: "1965-06-10",
      repeat: "yearly",
      timing: "up",
      pinned: false,
      archived: false,
      badge: "porcelain",
      lunar: null,
      remind: [0],
      order: 1,
      createdAt: 1,
      ...over,
    });
    const D = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi, 0, 0);
    const T = (y, mo, d, h = 0, mi = 0) => D(y, mo, d, h, mi).getTime();
    const titles = (list) => list.map((n) => [n.offset, n.title, n.body, n.occurrence]);

    const yearless = r.planReminders([mk({ date: "01-02", remind: [7, 0] })], { now: T(2026, 12, 24), time: "09:00" });
    eq(yearless.map((n) => n.at), [T(2026, 12, 26, 9), T(2027, 1, 2, 9)], "无年份生日跨年提前提醒");
    const moon = mk({ date: "08-15", lunar: { month: 8, day: 15, leap: false }, remind: [1, 0] });
    eq(r.planReminders([moon], { now: T(2024, 9, 1), time: "09:00" }).map((n) => n.at),
      [T(2024, 9, 16, 9), T(2024, 9, 17, 9)], "无年份农历生日按发生年换算公历后提醒");

    // 1) 多档提醒：按提醒时间排序，文案与 id 正确
    {
      const now = T(2026, 6, 1, 8, 0);
      const plan = r.planReminders([mk({ remind: [0, 3, 7] })], { now, time: "09:00" });
      eq(
        titles(plan),
        [
          [7, "妈妈生日 · 还有 7 天", "6月10日 · 生日", "2026-06-10"],
          [3, "妈妈生日 · 还有 3 天", "6月10日 · 生日", "2026-06-10"],
          [0, "妈妈生日 · 今天", "6月10日 · 生日", "2026-06-10"],
        ],
        "生日按 7/3/0 天前分别排出提醒",
      );
      eq(plan.map((n) => n.at), [T(2026, 6, 3, 9, 0), T(2026, 6, 7, 9, 0), T(2026, 6, 10, 9, 0)], "提醒时间为所选档位当天的 09:00");
      eq(plan.map((n) => n.id), ["remind:e1:20260610:7", "remind:e1:20260610:3", "remind:e1:20260610:0"], "通知 id 含条目、发生日与档位");
      eq(plan.every((n) => r.isReminderNotice(n.id)), true, "都是本插件的提醒通知");
      eq(plan.every((n) => r.entryIdFromNoticeId(n.id) === "e1"), true, "通知 id 可还原条目 id");
      eq(plan.every((n) => n.actions === undefined), true, "不传 actions 时不带按钮");
    }

    // 2) 手机端带「查看」按钮；英文语境文案与单复数；actions 不会被中文影响
    {
      const now = T(2026, 6, 1, 8, 0);
      const zh = r.planReminders([mk({ remind: [1] })], { now, time: "09:00", actions: true });
      eq(zh[0].title, "妈妈生日 · 还有 1 天", "中文提前 1 天文案");
      eq(zh[0].actions, [{ action: "open", title: "查看" }], "手机端通知带查看按钮");
      globalThis.nt.context = { language: "en" };
      const en = r.planReminders([mk({ remind: [0, 1, 3] })], { now, time: "09:00", actions: true });
      eq(en.map((n) => n.title), ["妈妈生日 · 3 days left", "妈妈生日 · 1 day left", "妈妈生日 · Today"], "英文单复数标题");
      eq(en.map((n) => n.body), ["Jun 10 · Birthday", "Jun 10 · Birthday", "Jun 10 · Birthday"], "英文正文");
      eq(en[0].actions[0].title, "View", "英文按钮文案");
      globalThis.nt.context = { language: "zh" };
    }

    // 3) 当天时间已过：生日跳过下一次周年（超出 30 天），每日重复顺延到明天
    {
      const early = T(2026, 6, 10, 8, 0);
      const later = T(2026, 6, 10, 10, 0);
      eq(r.planReminders([mk({ remind: [0] })], { now: early, time: "09:00" }).length, 1, "当天 08:00 时今天 09:00 的提醒仍可排");
      eq(r.planReminders([mk({ remind: [0] })], { now: early, time: "09:00" })[0].at, T(2026, 6, 10, 9, 0), "当天提醒时间为 09:00");
      eq(r.planReminders([mk({ remind: [0] })], { now: later, time: "09:00" }).length, 0, "生日当天 09:00 过后不再排（下一年超出 30 天）");
      const daily = mk({ type: "countdown", name: "喝水", date: "2026-06-01", repeat: "daily", remind: [0] });
      const plan = r.planReminders([daily], { now: later, time: "09:00" });
      eq(plan.map((n) => n.at), [T(2026, 6, 11, 9, 0)], "每日重复当天过点后顺延到明天 09:00");
      eq(plan[0].title, "喝水 · 今天", "每日提醒到点当天标题为今天");
    }

    // 4) 提前档位与每日重复：提前 7 天的提醒日是今天 / 明天
    {
      const daily = mk({ type: "countdown", name: "打卡", date: "2026-06-01", repeat: "daily", remind: [7] });
      eq(r.planReminders([daily], { now: T(2026, 6, 1, 8, 0), time: "09:00" })[0].at, T(2026, 6, 1, 9, 0), "每日重复提前 7 天可在今天 09:00 提醒");
      eq(r.planReminders([daily], { now: T(2026, 6, 1, 10, 0), time: "09:00" })[0].at, T(2026, 6, 2, 9, 0), "每日重复提前 7 天过点后明天提醒");
    }

    // 5) 不重复倒数日、30 天窗口与归档 / 不提醒
    {
      const now = T(2026, 6, 1, 8, 0);
      const one = mk({ type: "countdown", name: "考试", date: "2026-06-10", repeat: "none", remind: [0, 3] });
      eq(r.planReminders([one], { now, time: "09:00" }).map((n) => n.at), [T(2026, 6, 7, 9, 0), T(2026, 6, 10, 9, 0)], "一次性倒数日按多档排出");
      eq(r.planReminders([one], { now: T(2026, 6, 11, 8, 0), time: "09:00" }).length, 0, "已过的一次性倒数日不排提醒");
      const far = mk({ type: "countdown", name: "旅行", date: "2026-07-15", repeat: "none", remind: [0, 7] });
      eq(r.planReminders([far], { now, time: "09:00" }).length, 0, "超出 30 天的日子暂不排");
      const edge = mk({ type: "countdown", name: "月底", date: "2026-06-30", repeat: "none", remind: [0] });
      eq(r.planReminders([edge], { now, time: "09:00" }).length, 1, "30 天内（29 天后）的日子正常排");
      eq(r.planReminders([mk({ archived: true })], { now, time: "09:00" }).length, 0, "归档条目不提醒");
      eq(r.planReminders([mk({ remind: [] })], { now, time: "09:00" }).length, 0, "不提醒档位不排");
      const legacy = mk();
      delete legacy.remind;
      eq(r.planReminders([legacy], { now, time: "09:00" }).length, 1, "缺少提醒字段的旧条目按当天默认档位排");
    }

    // 6) 农历生日按农历发生日排提醒
    {
      const occ = lunar.lunarToSolar(2026, 2, 16, false);
      const occDay = new Date(occ.getFullYear(), occ.getMonth(), occ.getDate());
      const now = new Date(occDay.getFullYear(), occDay.getMonth(), occDay.getDate() - 10, 8, 0).getTime();
      const base = lunar.lunarToSolar(1995, 2, 16, false);
      const b = mk({
        date: `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, "0")}-${String(base.getDate()).padStart(2, "0")}`,
        lunar: { month: 2, day: 16, leap: false },
        remind: [0, 3],
      });
      const plan = r.planReminders([b], { now, time: "09:00" });
      const occStr = `${occDay.getFullYear()}-${String(occDay.getMonth() + 1).padStart(2, "0")}-${String(occDay.getDate()).padStart(2, "0")}`;
      eq(plan.map((n) => n.occurrence), [occStr, occStr], "农历生日按农历月日换算到今年公历");
      const at3 = new Date(occDay.getFullYear(), occDay.getMonth(), occDay.getDate() - 3, 9, 0).getTime();
      eq(plan[0].at, at3, "农历生日提前 3 天提醒");
    }

    // 7) 最多 20 条：按提醒时间优先，同一时间按条目序号稳定排序
    {
      const now = T(2026, 6, 1, 8, 0);
      const many = Array.from({ length: 25 }, (_, i) =>
        mk({ id: `e${String(i + 1).padStart(2, "0")}`, name: `日子${i + 1}`, date: "2026-06-10", order: i + 1 }),
      );
      const plan = r.planReminders(many, { now, time: "09:00" });
      eq(plan.length, 20, "最多只排 20 条");
      eq(plan[0].entryId, "e01", "同时间按条目创建序号排序");
      eq(plan[19].entryId, "e20", "排在第 20 位的是序号 20");
      eq(plan.every((n, i) => i === 0 || plan[i - 1].at <= n.at), true, "排程按提醒时间升序");
    }

    // 8) 差量同步：只取消过期 / 变更项，只补排新增 / 变更项
    {
      const now = T(2026, 6, 1, 8, 0);
      const desired = r.planReminders([mk({ remind: [0, 3] })], { now, time: "09:00", actions: true });
      const existing = [
        { id: "other:1", at: desired[0].at, title: "别的插件" },
        { id: desired[0].id, ...desired[0] },
        { id: "remind:stale:20260601:0", at: now + 3600_000, title: "旧提醒" },
      ];
      const diff = r.diffNotices(existing, desired);
      eq(diff.cancel, ["remind:stale:20260601:0"], "已不存在的提醒被取消，未变化的不动，非本插件通知忽略");
      eq(diff.schedule.map((n) => n.id), [desired[1].id], "只补排缺少的一条");
      // 文案变化（切语言 / 改名）时同 id 取消重排
      const renamed = r.planReminders([mk({ name: "新名字", remind: [0, 3] })], { now, time: "09:00", actions: true });
      const diff2 = r.diffNotices([{ id: desired[0].id, ...desired[0] }], renamed);
      eq(diff2.cancel, [renamed[0].id], "文案变化时取消旧通知");
      eq(diff2.schedule.map((n) => n.id), [renamed[0].id, renamed[1].id], "重新排入新文案的提醒");
      // 关闭总开关：全部取消
      eq(r.diffNotices([{ id: desired[0].id, ...desired[0] }], []), { cancel: [desired[0].id], schedule: [] }, "清空目标时取消全部本插件提醒");
    }

    // 9) 通知 id 解析与长 id 截断
    {
      eq(r.entryIdFromNoticeId("remind:abc:20260610:0"), "abc", "普通 id 还原");
      eq(r.entryIdFromNoticeId("other:abc:20260610:0"), null, "非本插件前缀返回 null");
      const longId = "x".repeat(80);
      const plan = r.planReminders([mk({ id: longId })], { now: T(2026, 6, 1, 8, 0), time: "09:00" });
      eq(plan[0].id.length <= 64, true, "超长条目 id 的通知 id 仍不超过 64 字符");
      eq(r.entryIdFromNoticeId(plan[0].id), "x".repeat(46), "超长 id 截断后仍可解析出前缀部分");
    }

    // 10) 模型迁移与偏好校验
    {
      eq(m.newEntry("birthday", 1).remind, [0], "新建条目默认当天提醒");
      eq([m.normalizeRemind(undefined), m.normalizeRemind(5), m.normalizeRemind([])], [[0], [0], []], "旧数字字段回退默认当天；显式空数组保留不提醒");
      eq(m.normalizeRemind([7, 3, 7, 2, "1"]), [3, 7], "档位去重、过滤非法值并升序");
      const migrated = m.normalizeEntry({ id: "old", type: "birthday", icon: "gift", name: "旧", date: "1990-01-01", remind: 5 });
      eq(migrated.remind, [0], "迁移旧数据时补齐默认提醒档位并丢弃旧数字字段");
      eq([prefs.normalizeRemindTime("07:05"), prefs.normalizeRemindTime("24:00"), prefs.normalizeRemindTime("7:05"), prefs.normalizeRemindTime(undefined)], ["07:05", "09:00", "09:00", "09:00"], "提醒时间只接受合法 HH:MM，否则回退 09:00");
      eq(prefs.savedPanelHeader(), true, "面板标题栏默认显示");
      prefs.savePanelHeader(false);
      eq(prefs.savedPanelHeader(), false, "面板标题栏可关闭");
      prefs.savePanelHeader(true);
      eq(prefs.savedPanelHeader(), true, "面板标题栏可重新开启");
      eq(prefs.CARD_SLOTS, 3, "卡片槽位为 3，与主页置顶上限一致");
      eq([prefs.savedCardEntry(0), prefs.savedCardEntry(1), prefs.savedCardEntry(2)], ["", "", ""], "三张卡片展示日子默认自动");
      prefs.saveCardEntry(0, "entry-1");
      prefs.saveCardEntry(2, "entry-3");
      eq([prefs.savedCardEntry(0), prefs.savedCardEntry(1), prefs.savedCardEntry(2)], ["entry-1", "", "entry-3"], "每张卡片可分别指定日子，互不影响");
      prefs.saveCardEntry(0, "");
      prefs.saveCardEntry(2, "");
      eq([prefs.savedCardEntry(0), prefs.savedCardEntry(2)], ["", ""], "每张卡片可分别恢复为自动");
      eq([i18n.remindChipLabel(0), i18n.remindChipLabel(1), i18n.remindChipLabel(7)], ["当天", "提前1天", "提前7天"], "提醒档位中文标签");
    }
  } finally {
    globalThis.nt.context = prevContext;
  }

  const total = pass + fail;
  console.log(`\n提醒测试: ${total} 项, ${pass} 通过, ${fail} 失败`);
  return fail === 0;
}
