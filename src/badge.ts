/** 置顶生日周岁徽章的金属配色：固定色值不随主题变化，统一在这里维护并由 JS 注入。 */
import type { BadgeTone } from "./model";

interface BadgePalette {
  /** 135° 金属渐变五个色标（高光 → 暗部 → 回亮 → 高光）。 */
  m1: string;
  m2: string;
  m3: string;
  m4: string;
  m5: string;
  /** 文字色与压印高光。 */
  ink: string;
  hi: string;
  /** 底部倒角暗边与 1px 金属描边。 */
  bevel: string;
  ring: string;
}

const PALETTES: Record<BadgeTone, BadgePalette> = {
  gold: {
    m1: "#fbeccf",
    m2: "#e7c583",
    m3: "#bd9047",
    m4: "#e9cc92",
    m5: "#f9e9c4",
    ink: "#4a3410",
    hi: "rgba(255, 255, 255, 0.38)",
    bevel: "rgba(92, 62, 16, 0.38)",
    ring: "rgba(96, 64, 20, 0.42)",
  },
  silver: {
    m1: "#f8fbfc",
    m2: "#dbe2e6",
    m3: "#a3afb6",
    m4: "#dde4e8",
    m5: "#f5f9fa",
    ink: "#2b373d",
    hi: "rgba(255, 255, 255, 0.55)",
    bevel: "rgba(40, 55, 62, 0.38)",
    ring: "rgba(92, 106, 114, 0.45)",
  },
  peach: {
    m1: "#fff7f0",
    m2: "#fbd9c6",
    m3: "#e7a184",
    m4: "#fbd5c0",
    m5: "#fff5ec",
    ink: "#66331f",
    hi: "rgba(255, 255, 255, 0.42)",
    bevel: "rgba(128, 64, 38, 0.34)",
    ring: "rgba(152, 82, 54, 0.4)",
  },
  porcelain: {
    m1: "#ffffff",
    m2: "#f7f6f3",
    m3: "#e0ddd7",
    m4: "#faf9f6",
    m5: "#ffffff",
    ink: "#45413a",
    hi: "rgba(255, 255, 255, 0.85)",
    bevel: "rgba(122, 116, 105, 0.28)",
    ring: "rgba(150, 144, 133, 0.4)",
  },
};

/** 给元素套上某一种金属徽章的配色变量（与 style.css 里的 .age-badge 配合）。 */
export function stampBadge(node: HTMLElement, tone: BadgeTone): void {
  const p = PALETTES[tone];
  node.style.setProperty("--m1", p.m1);
  node.style.setProperty("--m2", p.m2);
  node.style.setProperty("--m3", p.m3);
  node.style.setProperty("--m4", p.m4);
  node.style.setProperty("--m5", p.m5);
  node.style.setProperty("--b-ink", p.ink);
  node.style.setProperty("--b-hi", p.hi);
  node.style.setProperty("--b-bevel", p.bevel);
  node.style.setProperty("--b-ring", p.ring);
  node.style.setProperty("--b-sheen", "rgba(255, 255, 255, 0.95)");
  node.style.setProperty("--b-sheen-soft", "rgba(255, 255, 255, 0.72)");
  node.style.setProperty("--b-shadow", "rgba(0, 0, 0, 0.24)");
}
