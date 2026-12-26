import "./base.css";
import "./entry-shared.css";
import "./form.css";
import { syncContext } from "./env";
import { showForm } from "./form";
import { checkpointFormDraft, formEntryJson } from "./form-dialog-data";
import { normalizeEntry } from "./model";
import { installNeutralTokens } from "./neutral";
import { loadPrefs } from "./prefs";

installNeutralTokens();
document.documentElement.classList.add("host-form");
syncContext();
nt.on("context", syncContext);

async function start() {
  const args = nt.context.args;
  if (!args || typeof args !== "object" || Array.isArray(args)) {
    await nt.ui.close();
    return;
  }
  const initial = normalizeEntry(args.initial);
  const key = args.key;
  if (!initial || typeof key !== "string") {
    await nt.ui.close();
    return;
  }
  await loadPrefs();
  const form = showForm({
    initial,
    initialDraft: normalizeEntry(args.draft) ?? undefined,
    saveError: args.saveError === "saveFailed" || args.saveError === "saveMissing" ? args.saveError : undefined,
    onDraft(draft) {
      checkpointFormDraft(key, draft);
    },
    onClose(result) {
      return nt.ui.close({ kind: result.kind, draft: formEntryJson(result.draft) });
    },
  });

  function registerBack() {
    nt.ui.onBack(() => {
      // 宿主消费一层返回；仍在当前 iframe 时继续处理下一次返回。
      form.back();
      registerBack();
    });
  }
  if (typeof nt.ui.onBack === "function") registerBack();
}

void start();
