import { entryEditKey, isValidEntryDate, normalizeEntry, saveEditedEntry, saveEntry, type Entry } from "./model";
import { t } from "./i18n";

/** 跨 iframe 传递可序列化的表单记录。 */
export function formEntryJson(entry: Entry | null | undefined) {
  return entry ? { ...entry, lunar: entry.lunar ? { ...entry.lunar } : null } : null;
}

export type FormSaveError = "saveFailed" | "saveMissing";
export type FormCloseResult = { kind: "submit"; draft: Entry } | { kind: "discard"; draft: Entry | null };

const DRAFT_PREFIX = "ui/form-draft/";

/** 宿主的 × / 遮罩只返回 null。在每次用户改动时，立即向宿主发一份本机快照。 */
export function checkpointFormDraft(key: string, draft: Entry): void {
  const snapshot = formEntryJson(draft);
  if (!snapshot) return;
  void nt.device.storage.set(key, snapshot).catch((err: unknown) => {
    console.warn("[countdown] 表单草稿快照写入失败", err);
  });
}

function matchingDraft(raw: unknown, initial: Entry): Entry | null {
  const draft = normalizeEntry(raw);
  return draft?.id === initial.id && draft.type === initial.type ? draft : null;
}

async function pruneDraftCheckpoints() {
  // 如果应用在表单打开时退出，清除没有走到 finally 的临时快照，避免占满本机配额。
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for (const key of await nt.device.storage.keys()) {
    if (key.startsWith(DRAFT_PREFIX) && Number(key.slice(DRAFT_PREFIX.length).split("/")[0]) < cutoff) {
      await nt.device.storage.remove(key);
    }
  }
}

/** 主页持有保存流程；表单 iframe 关闭后，写入、并发确认与重试不再依赖该 iframe。 */
export async function runFormDialog(title: string, initial: Entry, isNew: boolean, restored?: Entry) {
  let retryDraft = restored ?? null;
  let saveError: FormSaveError | null = null;
  const discard = (draft: Entry | null, openFailed = false) => ({
    saved: null,
    discarded: draft && entryEditKey(draft) !== entryEditKey(initial) ? draft : null,
    openFailed,
  });
  void pruneDraftCheckpoints().catch(() => {});

  for (;;) {
    const key = `${DRAFT_PREFIX}${Date.now()}/${nt.id()}`;
    let draft: Entry;
    try {
      const result = await nt.ui.dialog("entry-form", {
        title,
        args: { initial: formEntryJson(initial), isNew, draft: formEntryJson(retryDraft), key, saveError },
      });
      const out = result && typeof result === "object" && !Array.isArray(result) ? result : null;
      if (out?.kind === "discard") return discard(matchingDraft(out.draft, initial));
      const submitted = out?.kind === "submit" ? matchingDraft(out.draft, initial) : null;
      if (!submitted || !submitted.name.trim() || !isValidEntryDate(submitted)) {
        const checkpoint = await nt.device.storage.get(key).catch(() => undefined);
        return discard(matchingDraft(checkpoint, initial) ?? retryDraft);
      }
      draft = submitted;
    } catch (err) {
      console.warn("[countdown] 表单对话框打开失败", err);
      return discard(retryDraft, true);
    } finally {
      await nt.device.storage.remove(key).catch(() => {});
    }

    retryDraft = draft;
    const submitted = {
      ...draft,
      name: !isNew && draft.name === initial.name ? initial.name : draft.name.trim(),
      note: !isNew && draft.note === initial.note ? initial.note : draft.note.trim(),
    };
    try {
      if (isNew) {
        await saveEntry(submitted);
        return { saved: submitted, discarded: null, openFailed: false };
      }
      const edited = await saveEditedEntry(initial, submitted, (fields) => nt.ui.confirm(t("saveConflict", {
        fields: fields.map((field) => t(field === "schedule" ? "saveScheduleField" : field)).join(", "),
      })));
      if (edited.status === "saved") return { saved: edited.entry, discarded: null, openFailed: false };
      saveError = edited.status === "missing" ? "saveMissing" : null;
    } catch {
      saveError = "saveFailed";
    }
  }
}
