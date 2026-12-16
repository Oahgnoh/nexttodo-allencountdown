/** 时刻纯逻辑的单元测试：解析、规范化、选项数据与常用时间（不依赖浏览器）。 */
export default async function runTimeTests(tm) {
  const { DEFAULT_TIME, HOURS, MINUTES, QUICK_TIMES, pad2, parseTime, normalizeTime, formatTime } = tm;
  let pass = 0;
  let fail = 0;
  const eq = (a, e, label) => {
    if (JSON.stringify(a) === JSON.stringify(e)) pass++;
    else {
      fail++;
      console.log(`FAIL ${label}: got ${JSON.stringify(a)} expect ${JSON.stringify(e)}`);
    }
  };

  // pad2
  eq(pad2(0), "00", "pad2 0");
  eq(pad2(9), "09", "pad2 9");
  eq(pad2(23), "23", "pad2 23");
  eq(pad2(59), "59", "pad2 59");

  // 列选项
  eq(HOURS.length, 24, "小时 24 项");
  eq(HOURS[0], 0, "小时从 0 起");
  eq(HOURS[23], 23, "小时到 23 止");
  eq(MINUTES.length, 60, "分钟 60 项");
  eq(MINUTES[59], 59, "分钟到 59 止");
  eq(DEFAULT_TIME, "09:00", "默认时刻 09:00");

  // parseTime：合法
  eq(parseTime("09:00"), [9, 0], "解析 09:00");
  eq(parseTime("00:00"), [0, 0], "解析 00:00");
  eq(parseTime("23:59"), [23, 59], "解析 23:59");
  eq(parseTime("9:05"), [9, 5], "解析单位数小时 9:05");
  eq(parseTime("7:30"), [7, 30], "解析 7:30");
  // parseTime：非法一律回退 [9,0]
  eq(parseTime("24:00"), [9, 0], "小时 24 越界回退");
  eq(parseTime("12:60"), [9, 0], "分钟 60 越界回退");
  eq(parseTime("-1:00"), [9, 0], "负数回退");
  eq(parseTime("12:5"), [9, 0], "分钟非两位回退");
  eq(parseTime("abc"), [9, 0], "乱码回退");
  eq(parseTime(""), [9, 0], "空串回退");
  eq(parseTime(null), [9, 0], "null 回退");
  eq(parseTime(undefined), [9, 0], "undefined 回退");
  eq(parseTime(900), [9, 0], "数字回退");
  eq(parseTime({}), [9, 0], "对象回退");

  // normalizeTime
  eq(normalizeTime("9:00"), "09:00", "规范化补零小时");
  eq(normalizeTime("09:00"), "09:00", "规范化已是标准");
  eq(normalizeTime("7:5"), "09:00", "非法规范化回退");
  eq(normalizeTime("25:00"), "09:00", "越界规范化回退");
  eq(normalizeTime(""), "09:00", "空值规范化回退默认");

  // formatTime
  eq(formatTime(9, 0), "09:00", "formatTime 09:00");
  eq(formatTime(0, 5), "00:05", "formatTime 00:05");
  eq(formatTime(23, 59), "23:59", "formatTime 23:59");

  // 常用时间：全部合法、无重复、含默认值，且都能被 parseTime 还原
  eq(QUICK_TIMES.length, 6, "常用时间 6 个");
  eq(new Set(QUICK_TIMES).size, QUICK_TIMES.length, "常用时间无重复");
  eq(QUICK_TIMES.every((v) => normalizeTime(v) === v), true, "常用时间均为规范 HH:MM");
  eq(QUICK_TIMES.includes(DEFAULT_TIME), true, "常用时间包含默认 09:00");
  eq(QUICK_TIMES.every((v) => { const [h, m] = parseTime(v); return formatTime(h, m) === v; }), true, "常用时间解析往返一致");

  // 选项数据与菜单值的一一对应：choose 用 String(v) 作值、pad2(v) 作标签
  let menuRoundTrip = true;
  for (const list of [HOURS, MINUTES]) {
    for (const v of list) {
      const label = pad2(v);
      if (Number(String(v)) !== v || label.length !== 2 || Number(label) !== v) menuRoundTrip = false;
    }
  }
  eq(menuRoundTrip, true, "选项值/标签与数值往返一致");

  console.log(`时刻逻辑: ${pass} 通过, ${fail} 失败`);
  return fail === 0;
}
