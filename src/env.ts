/** 把主题明暗、布局与语言同步到根元素，供样式分支与无障碍属性使用。 */
export function syncContext(): void {
  const root = document.documentElement;
  const theme = nt.context.theme as { dark?: boolean; base?: string } | undefined;
  root.dataset.scheme = theme?.dark ? "dark" : "light";
  root.dataset.layout = nt.context.layout === "wide" ? "wide" : "narrow";
  // 宿主会注入 data-nt-theme；旧环境没有时用上下文的基底名兜底（仅用于玻璃面板等少量分支）
  if (!root.dataset.ntTheme && theme?.base) root.dataset.ntTheme = theme.base;
  root.lang = nt.context.language === "en" ? "en" : "zh-CN";
}
