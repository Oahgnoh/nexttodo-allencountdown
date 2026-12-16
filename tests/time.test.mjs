/** 时刻纯逻辑的单元测试：解析、规范化、列选项与滚轮索引换算（不依赖浏览器）。 */
export default async function runTimeTests(tm) {
  const { DEFAULT_TIME, HOURS, MINUTES, pad2, parseTime, normalizeTime, formatTime, indexFromScroll, scrollFromIndex, clampIndex } = tm;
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

  // indexFromScroll：四舍五入且夹在边界
  eq(indexFromScroll(0, 44, 24), 0, "滚动 0 → 索引 0");
  eq(indexFromScroll(44, 44, 24), 1, "滚动 44 → 索引 1");
  eq(indexFromScroll(20, 44, 24), 0, "滚动 20 → 索引 0（向下取整侧）");
  eq(indexFromScroll(24, 44, 24), 1, "滚动 24 → 索引 1（向上取整侧）");
  eq(indexFromScroll(99999, 44, 24), 23, "超大滚动夹到末项");
  eq(indexFromScroll(-100, 44, 24), 0, "负滚动夹到首项");
  eq(indexFromScroll(200, 0, 24), 0, "itemHeight 0 防除零");
  eq(indexFromScroll(200, 44, 0), 0, "length 0 防越界");

  // scrollFromIndex
  eq(scrollFromIndex(0, 44), 0, "索引 0 → 滚动 0");
  eq(scrollFromIndex(9, 44), 396, "索引 9 → 滚动 396");
  eq(scrollFromIndex(23, 44), 1012, "索引 23 → 滚动 1012");

  // clampIndex
  eq(clampIndex(5, 24), 5, "clamp 中间值不变");
  eq(clampIndex(-3, 24), 0, "clamp 负数到 0");
  eq(clampIndex(99, 24), 23, "clamp 超界到末项");

  // 往返一致性：任意索引 scroll→index 应还原
  let roundTrip = true;
  for (const len of [24, 60]) {
    for (let i = 0; i < len; i++) {
      if (indexFromScroll(scrollFromIndex(i, 44), 44, len) !== i) roundTrip = false;
    }
  }
  eq(roundTrip, true, "所有索引 scroll↔index 往返一致");

  console.log(`时刻逻辑: ${pass} 通过, ${fail} 失败`);
  return fail === 0;
}
