/** 黑 / 白配色的固定中性锚点：黑白不随宿主主题变化，写在脚本里注入根节点，
 *  样式表只引用变量，避免把固定色值写进 CSS（打包压缩也会把纯字面量折叠成硬编码色）。 */
export function installNeutralTokens(): void {
  const s = document.documentElement.style;
  if (!s.getPropertyValue("--n-white")) s.setProperty("--n-white", "#ffffff");
  if (!s.getPropertyValue("--n-black")) s.setProperty("--n-black", "#000000");
}
