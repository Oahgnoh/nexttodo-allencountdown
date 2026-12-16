/** 后台页：NextTodo 开着时定期重算通知排程，把新进入 30 天窗口的日子补排进去。 */

import { syncContext } from "./env";
import { syncNotifications } from "./notify";

syncContext();
// 启动时排一次；之后每小时重算（宿主要求后台定时器不短于 1 分钟）
void syncNotifications();
window.setInterval(() => void syncNotifications(), 60 * 60 * 1000);
nt.on("context", () => {
  syncContext();
  void syncNotifications();
});
