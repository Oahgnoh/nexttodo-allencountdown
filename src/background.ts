/** 插件后台：处理 Agent 动作、日期提醒、卡片和通知点击。 */

import { registerAgentActions } from "./agent";
import { TAP_KEY, entryIdFromNoticeId, remindersPending, syncReminders } from "./reminders";
import { syncCards } from "./cards";

registerAgentActions();

/** 通知点击（点通知本身 action 为 null，点「查看」按钮为 open）：记下条目，等主页打开时直达详情。 */
nt.on("notification", ({ id }) => {
  const entryId = entryIdFromNoticeId(id);
  if (!entryId) return;
  void nt.device.storage.set(TAP_KEY, { entryId, at: Date.now() }).catch((err) => {
    console.warn("[countdown] 记录通知点击失败", err);
  });
});

const TICK_MS = 60_000;
const RECONCILE_MS = 5 * 60_000;

function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

let lastDay = "";
let lastSync = 0;

function maybeSync(force = false): void {
  const now = Date.now();
  const day = dayKey(now);
  if (!force && !remindersPending() && day === lastDay && now - lastSync < RECONCILE_MS) return;
  lastDay = day;
  lastSync = now;
  void syncReminders();
  void syncCards();
}

// 后台启动、跨天、回到前台、重新联网或语言变化时重新对一遍排程；差量同步没有变化时不写通知。
maybeSync(true);
window.setInterval(() => maybeSync(), TICK_MS);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") maybeSync(true);
});
window.addEventListener("online", () => maybeSync(true));
nt.on("context", () => maybeSync(true));
