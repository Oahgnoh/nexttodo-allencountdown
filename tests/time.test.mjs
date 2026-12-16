/** 时刻纯逻辑的单元测试：解析、规范化、默认值（不依赖浏览器）。 */
export default async function runTimeTests(tm) {
  const { DEFAULT_TIME, pad2, parseTime, normalizeTime } = tm;
  let pass = 0;
  let fail = 0;
  const eq = (a, e, label) => {
    if (JSON.stringify(a) === JSON.stringify(e)) pass++;
    else {
      fail++;
      console.log(`FAIL ${label}: got ${JSON.stringify(a)} expect ${JSON.stringify(e)}`);
    }
  };

  // 默认值与补零
  eq(DEFAULT_TIME, "09:00", "默认时刻 09:00");
  eq(pad2(0), "00", "pad2 0");
  eq(pad2(9), "09", "pad2 9");
  eq(pad2(23), "23", "pad2 23");
  eq(pad2(59), "59", "pad2 59");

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

  console.log(`时刻逻辑: ${pass} 通过, ${fail} 失败`);
  return fail === 0;
}
