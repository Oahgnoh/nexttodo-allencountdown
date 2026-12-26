import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

export default async function runAgentTests(model, agent, reminders) {
  const manifest = JSON.parse(readFileSync(new URL("../plugin.json", import.meta.url), "utf8"));
  const previous = globalThis.nt;
  const handlers = new Map();
  const store = new Map([["pref/shape", "rounded"], ["pref/remindTime", "10:15"]]);
  const scheduled = new Map();
  const cards = new Map();
  const writes = [];
  let serial = 0;
  let beforeGet;
  let rejectName;
  let rateLimitedName;
  const day = (n) => model.dateStr(model.addDays(model.todayStart(), n));
  const run = (action, args = {}) => handlers.get(action)(args);
  const add = (...entries) => run("add_entries", { entries, confirmCount: entries.length });
  const read = (id) => store.get(`entry/${id}`);
  globalThis.nt = {
    context: { language: "zh", can: { notify: true } },
    id: () => `test-${++serial}`,
    actions: { handle(id, fn) { assert.ok(!handlers.has(id)); handlers.set(id, fn); } },
    storage: {
      keys: async () => [...store.keys()],
      get: async (key) => { beforeGet?.(key); return structuredClone(store.get(key)); },
      async set(key, value) {
        if (rateLimitedName && value.name === rateLimitedName) throw Object.assign(new Error("limited"), { code: "too_fast" });
        if (rejectName && value.name === rejectName) throw Object.assign(new Error("denied"), { code: "forbidden" });
        writes.push(key);
        store.set(key, structuredClone(value));
      },
      async remove(key) { writes.push(key); store.delete(key); },
    },
    notify: {
      list: async () => [...scheduled.values()],
      async schedule(n) { await Promise.resolve(); writes.push("schedule"); scheduled.set(n.id, n); },
      async cancel(id) { writes.push("cancel"); scheduled.delete(id); },
    },
    cards: {
      list: async () => [...cards].map(([name, card]) => ({ name, card })),
      async set(diff) {
        await Promise.resolve();
        writes.push("cards");
        for (const [key, card] of Object.entries(diff)) card ? cards.set(key, card) : cards.delete(key);
      },
    },
  };

  try {
    agent.registerAgentActions();
    const actions = manifest.agent.actions;
    assert.deepEqual([...handlers.keys()], actions.map((a) => a.id));
    assert.deepEqual(actions.filter((a) => !a.changes).map((a) => a.id), ["list_entries", "get_entry"]);
    assert.deepEqual(manifest.permissions, ["notify"]);
    for (const a of actions) {
      assert.ok(a.description.zh && a.description.en && !a.queue);
      assert.equal(a.params.additionalProperties, false);
    }
    const schema = (id) => actions.find((a) => a.id === id).params;
    assert.deepEqual(schema("delete_entry").required, ["id", "confirmName", "confirmSolarDate"]);
    assert.equal(schema("add_entries").properties.entries.items.additionalProperties, false);
    assert.equal(schema("add_entries").properties.entries.maxItems, 50);
    assert.equal(schema("add_entries").properties.confirmCount.maximum, 50);
    assert.equal(schema("update_entry").properties.type, undefined);
    assert.equal((await run("list_entries")).total, 0);
    await assert.rejects(run("get_entry", { id: "missing" }), /list_entries/);

    const trip = { name: "  Trip  ", date: day(10), type: "countdown", note: "  Seaside  ", remind: [7, 0] };
    const birthday = { type: "birthday", name: "妈妈", calendar: "lunar", date: "2024-08-15", remind: [] };
    const together = { type: "anniversary", name: "相识", date: day(-999), startDayOne: true, remind: [] };
    await assert.rejects(run("add_entries", { entries: [trip, birthday] }), /confirmCount/);
    await assert.rejects(run("add_entries", { entries: [trip], confirmCount: 2 }), /confirmCount/);
    await assert.rejects(add(...Array(51).fill(trip)), /1–50/);
    await assert.rejects(add(), /1–50/);
    for (const invalid of [
      { ...trip, name: "  " }, { ...trip, name: "😀".repeat(31) }, { ...trip, note: "n".repeat(201) },
      { ...trip, date: "2025-02-29" }, { ...trip, date: "2027-4-01" }, { ...trip, remind: [2] },
      { ...trip, calendar: "lunar", date: "2024-01-01" }, { ...trip, timing: "down" },
      { ...birthday, repeat: "monthly" }, { ...birthday, calendar: "lunar_leap" }, { ...birthday, date: "2024-08-31" },
      { ...trip, date: "01-01" }, { ...together, date: "01-01" }, { ...birthday, date: "01-31" },
      { ...birthday, calendar: "solar", date: "02-30" }, { ...birthday, date: "13-01" }, { ...birthday, date: "5-20" },
      { ...together, repeat: "weekly" }, { ...together, timing: "down" },
    ]) await assert.rejects(add(trip, invalid), /entries\[1\]/);
    assert.deepEqual(writes, [], "invalid batches must not partially write");

    const result = await add(trip, birthday, together, trip);
    assert.equal(result.created, 3);
    assert.deepEqual(result.results.map((r) => r.status), ["created", "created", "created", "skipped"]);
    const [a, b, c] = result.results.map((r) => r.entry);
    assert.equal(result.results[3].entry.id, a.id);
    assert.equal(a.name, "Trip");
    assert.equal(read(a.id).note, "Seaside");
    assert.equal(read(a.id).shape, "rounded");
    assert.equal(read(a.id).v, model.ENTRY_SCHEMA);
    assert.deepEqual(read(a.id).remind, [0, 7]);
    assert.equal(a.daysUntil, 10);
    assert.equal(b.solarDate, "2024-09-17");
    assert.equal(b.date, birthday.date);
    assert.equal(b.repeat, "yearly");
    assert.equal(c.countedDays, 1000);
    assert.equal(scheduled.size, 2);
    assert.ok(cards.size > 0, "card reconciliation must finish before returning");
    assert.equal(result.reminders.time, "10:15");
    const before = writes.length;
    assert.equal((await add({ ...trip, note: "do not replace" })).created, 0);
    assert.equal(read(a.id).note, "Seaside");
    assert.equal((await run("list_entries", { query: "sEA" })).entries[0].id, a.id);
    assert.equal((await run("list_entries", { type: "birthday" })).entries[0].age, model.ageOf(read(b.id), model.todayStart()));
    const info = await run("get_entry", { id: c.id, milestoneDay: 1000 });
    assert.deepEqual(info.milestone, { day: 1000, date: day(0), daysUntil: 0 });
    assert.equal(info.entry.daysSinceStart, 999);
    await assert.rejects(run("get_entry", { id: b.id, milestoneDay: 1 }), /纪念日/);
    assert.equal(writes.length, before, "queries and skipped imports must not write");

    const update = (id, patch) => run("update_entry", { id, ...patch });
    await assert.rejects(update(b.id, { date: "2025-01-01" }), /calendar/);
    await assert.rejects(update(b.id, { calendar: "solar" }), /calendar/);
    const leap = (await update(b.id, { calendar: "lunar_leap", date: "2023-02-01" })).entry;
    assert.equal(leap.solarDate, "2023-03-22");
    assert.equal(leap.calendar, "lunar_leap");
    await update(b.id, { note: "保留闰月" });
    assert.equal(read(b.id).lunar.leap, true);
    await update(b.id, { calendar: "solar", date: "2000-02-29" });
    assert.equal(read(b.id).lunar, null);
    await update(c.id, { startDayOne: false });
    assert.equal((await run("get_entry", { id: c.id, milestoneDay: 1000 })).milestone.daysUntil, 1);
    await update(a.id, { remind: [] });
    assert.equal(scheduled.size, 0);
    assert.ok(writes.includes("cancel"));
    assert.equal(read(a.id).date, trip.date);

    // 模拟读草稿后、写入前的异端修改和删除。
    const race = (id, mutate) => {
      let reads = 0;
      beforeGet = (key) => { if (key === `entry/${id}` && ++reads === 2) mutate(read(id), key); };
    };
    race(a.id, (e) => { e.pinned = true; e.note = "new note"; });
    await update(a.id, { name: "同行" });
    assert.ok(read(a.id).pinned);
    assert.equal(read(a.id).note, "new note");
    race(a.id, (e) => { e.name = "remote"; });
    await assert.rejects(update(a.id, { name: "local" }), /重新查询/);
    assert.equal(read(a.id).name, "remote");
    race(c.id, (_, key) => store.delete(key));
    await assert.rejects(update(c.id, { remind: [1] }), /重新查询/);
    assert.equal(read(c.id), undefined);
    beforeGet = undefined;

    read(b.id).archived = true;
    assert.equal((await run("list_entries", { scope: "archived" })).total, 1);
    await assert.rejects(update(b.id, { note: "edit" }), /恢复/);
    const remove = (name, date) => run("delete_entry", { id: a.id, confirmName: name, confirmSolarDate: date });
    await assert.rejects(remove("Trip", trip.date), /未删除/);
    await assert.rejects(remove("remote", day(0)), /未删除/);
    assert.ok(read(a.id));
    assert.deepEqual(await remove("remote", trip.date), { deleted: a.id });
    assert.equal(read(a.id), undefined);
    assert.equal((await run("list_entries")).total, 0);
    nt.context.language = "en";
    await assert.rejects(remove("remote", trip.date), /Entry not found/);

    const batch = [-1, 0, 30, 31].map((n) => ({ type: "countdown", name: `T${n}`, date: day(n), remind: [] }));
    rejectName = "T0";
    await assert.rejects(add(...batch), /row 2; 1 created/);
    rejectName = undefined;
    assert.equal((await add(...batch)).created, 3);
    assert.equal((await run("list_entries", { withinDays: 0 })).total, 1);
    const first = await run("list_entries", { withinDays: 30, limit: 1 });
    assert.equal(first.total, 2);
    assert.equal(first.entries[0].daysUntil, 0);
    assert.equal(first.nextOffset, 1);
    const last = await run("list_entries", { withinDays: 30, offset: first.nextOffset });
    assert.equal(last.entries[0].daysUntil, 30);
    assert.equal(last.nextOffset, null);
    assert.equal((await run("list_entries", { scope: "all" })).total, 5);
    assert.equal((await run("list_entries", { query: "T-1" })).entries[0].nextDate, null);
    store.set("pref/remindEnabled", false);
    const single = await run("add_entries", { entries: [trip] });
    assert.equal(single.reminders.enabled, false);
    assert.equal(scheduled.size, 0);

    const noYear = { type: "birthday", name: "Alex", date: "08-15", remind: [7, 0] };
    const lunar = { ...noYear, calendar: "lunar" };
    const added = await add(noYear, lunar, { ...noYear, calendar: "lunar_leap" }, lunar);
    assert.equal(added.created, 3, "yearless duplicate keys include the selected calendar");
    const moon = added.results[1].entry;
    assert.equal(moon.confirmSolarDate, "lunar:08-15");
    assert.equal(added.results[3].entry.id, moon.id);
    const detail = (await run("get_entry", { id: moon.id })).entry;
    assert.deepEqual([detail.date, detail.calendar, detail.yearKnown, detail.age, detail.nextAge, detail.solarDate, detail.daysSinceStart],
      ["08-15", "lunar", false, null, null, null, null]);
    assert.equal(detail.nextDate, day(detail.daysUntil));
    assert.equal((await run("list_entries", { query: "Alex" })).entries.length, 3);
    assert.equal((await update(moon.id, { note: "edited" })).entry.date, "08-15");
    assert.equal((await update(moon.id, { date: "1990-08-15", calendar: "lunar" })).entry.yearKnown, true);
    assert.equal((await update(moon.id, { date: "08-15", calendar: "solar" })).entry.age, null);
    const deleteMoon = (confirmSolarDate) => run("delete_entry", { id: moon.id, confirmName: moon.name, confirmSolarDate });
    await assert.rejects(deleteMoon(moon.confirmSolarDate), /Not deleted/);
    assert.deepEqual(await deleteMoon("solar:08-15"), { deleted: moon.id });
    for (const description of Object.values(actions.find((a) => a.id === "add_entries").description)) {
      const args = JSON.parse(description.slice(description.indexOf("{")));
      assert.equal((await run("add_entries", args)).created, 2, "manifest examples must run verbatim");
    }

    store.set("pref/remindEnabled", true);
    const many = Array.from({ length: 50 }, (_, i) => ({ ...noYear, date: day(2).slice(5), name: `Batch ${i}`, remind: [0] }));
    const beforeBatch = writes.length;
    await assert.rejects(add(...many.slice(0, 49), { ...noYear, date: "00-00" }), /entries\[49\]/);
    assert.equal(writes.length, beforeBatch, "validate the last row before saving any of the 50");
    const full = await add(...many);
    assert.equal(full.created, 50);
    assert.ok(Buffer.byteLength(JSON.stringify(full)) < 100 * 1024);
    assert.equal(full.nextBatchAfterSeconds, 60);
    assert.equal(full.reminders.syncPending, true);
    assert.ok(writes.length - beforeBatch <= 60, "storage, notifications and cards share the budget");
    assert.equal(scheduled.size, 9);
    await reminders.syncReminders();
    assert.equal(scheduled.size, 20);
    assert.equal(reminders.remindersPending(), false);
    assert.equal((await add(...many)).created, 0);
    const resumeRows = ["A", "B", "C"].map((name) => ({ ...noYear, name: `Resume ${name}`, remind: [] }));
    const restoreSleep = model.__setWriteSleep(async () => {});
    rateLimitedName = "Resume B";
    try {
      await assert.rejects(add(...resumeRows), /1 created.*60 seconds.*row 2/);
    } finally {
      rateLimitedName = undefined;
      restoreSleep();
    }
    assert.equal((await add(...resumeRows.slice(1))).created, 2);
    assert.equal((await run("list_entries", { query: "Resume" })).total, 3);
    assert.ok(writes.every((key) => key.startsWith("entry/") || ["cards", "schedule", "cancel"].includes(key)));
    console.log("PASS: Agent manifest, queries, lunar dates, milestones, reminders/cards, conflict handling, guarded deletes and retryable imports");
  } finally {
    globalThis.nt = previous;
  }
}
