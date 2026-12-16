/** 轻量 DOM 辅助与文本工具。 */

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function ntEl(name: string, cls?: string): HTMLElement {
  const node = document.createElement(name) as HTMLElement;
  if (cls) node.className = cls;
  return node;
}

/** 首字母大写，用于拼接 i18n 键与类型名。 */
export function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
