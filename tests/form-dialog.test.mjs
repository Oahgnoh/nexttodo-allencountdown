import assert from "node:assert/strict";

export default async function runFormDialogTests({ newEntry }, { checkpointFormDraft, runFormDialog }) {
  const previous = globalThis.nt;
  const storage = new Map();
  const checkpoints = new Map();
  const next = [];
  let writeError;
  let writes = 0;
  let open = false;
  let confirm = () => false;
  globalThis.nt = {
    ...previous,
    context: { language: "en" },
    storage: {
      get: async (key) => storage.get(key),
      set: async (key, value) => {
        assert.equal(open, false, "only the opener may save after the host dialog closes");
        if (writeError) throw writeError;
        ++writes;
        storage.set(key, value);
      },
    },
    device: { storage: {
      keys: async () => [...checkpoints.keys()],
      get: async (key) => checkpoints.get(key),
      set: async (key, value) => checkpoints.set(key, structuredClone(value)),
      remove: async (key) => checkpoints.delete(key),
    } },
    ui: {
      confirm: async (...args) => confirm(...args),
      dialog: async (id, options) => {
        assert.equal(id, "entry-form");
        assert.equal(open, false);
        const step = next.shift();
        // A sentinel stops unexpected extra retries from being confused with a normal cancellation.
        if (!step) throw new Error("Unexpected dialog");
        open = true;
        try { return await step(options.args); } finally { open = false; }
      },
    },
  };
  try {
    const initial = newEntry("countdown", 0);
    const draft = { ...initial, name: "  Preview ", note: " 未保存 ", shape: "rounded" };
    next.push(({ key }) => {
      checkpointFormDraft(key, draft);
      return null; // Native × or backdrop: no close payload.
    });
    assert.deepEqual(await runFormDialog("New", initial, true), { saved: null, discarded: draft, openFailed: false });
    assert.equal(checkpoints.size, 0);
    assert.equal(writes, 0);

    next.push((args) => {
      assert.deepEqual(args.draft, draft);
      return null;
    });
    assert.deepEqual((await runFormDialog("New", initial, true, draft)).discarded, draft);
    next.push(({ key }) => {
      checkpointFormDraft(key, initial); // Undo edits back to the unchanged initial value.
      return null;
    });
    assert.equal((await runFormDialog("New", initial, true, draft)).discarded, null);
    next.push(({ key }) => {
      checkpointFormDraft(key, draft); // Explicit discard result wins over a stale checkpoint.
      return { kind: "discard", draft: null };
    });
    assert.equal((await runFormDialog("New", initial, true)).discarded, null);

    next.push(() => {
      writeError = { code: "forbidden" };
      return { kind: "submit", draft };
    }, (args) => {
      assert.equal(args.saveError, "saveFailed");
      assert.deepEqual(args.draft, draft);
      writeError = undefined;
      return { kind: "submit", draft };
    });
    const created = (await runFormDialog("New", initial, true)).saved;
    assert.equal(created?.name, "Preview");
    assert.equal(created?.note, "未保存");
    assert.equal(created?.id, initial.id);
    assert.equal(writes, 1);

    const edit = { ...created, name: "My edit" };
    const id = `entry/${created.id}`;
    storage.set(id, { ...created, name: "Other device", note: "Their note" });
    const prompts = [];
    confirm = (message) => { prompts.push(message); return prompts.length === 2; };
    next.push(() => ({ kind: "submit", draft: edit }), (args) => {
      assert.equal(args.saveError, null);
      assert.deepEqual(args.draft, edit);
      assert.equal(writes, 1, "cancelled conflict must not commit");
      return { kind: "submit", draft: edit };
    });
    const merged = (await runFormDialog("Edit", created, false)).saved;
    assert.equal(prompts.length, 2);
    assert.equal(merged?.name, "My edit");
    assert.equal(merged?.note, "Their note");
    assert.equal(writes, 2);

    storage.delete(id);
    next.push(() => ({ kind: "submit", draft: edit }), (args) => {
      assert.equal(args.saveError, "saveMissing");
      return { kind: "discard", draft: args.draft };
    });
    assert.deepEqual((await runFormDialog("Edit", created, false)).discarded, edit);
    assert.equal(writes, 2, "deleted entry must not be recreated");
    const birthday = newEntry("birthday", 1);
    const monthDay = { ...birthday, name: "Moon", date: "08-15", lunar: { month: 8, day: 15, leap: false } };
    next.push(() => ({ kind: "submit", draft: monthDay }));
    assert.deepEqual((await runFormDialog("Birthday", birthday, true)).saved, monthDay);
    assert.equal(storage.get(`entry/${birthday.id}`).date, "08-15");
    next.push(() => ({ kind: "submit", draft: { ...monthDay, date: "2024-09-17" } }));
    assert.equal((await runFormDialog("Edit", monthDay, false)).saved.date, "2024-09-17");
    assert.equal(next.length, 0);
    assert.equal(checkpoints.size, 0);
    console.log("OK: host form draft recovery, deduplication, retry, conflict and deletion");
  } finally {
    globalThis.nt = previous;
  }
}
