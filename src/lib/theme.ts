export type AccentPreset = { id: string; name: string; color: string; ink: string };
export type BgPreset = {
  id: string;
  name: string;
  ink: string;
  ink2: string;
  raised: string;
  line: string;
};

export const ACCENTS: AccentPreset[] = [
  { id: "amber", name: "琥珀", color: "#f0a64e", ink: "#2a1a05" },
  { id: "coral", name: "珊瑚", color: "#ff7a70", ink: "#2b0f0c" },
  { id: "mint", name: "薄荷", color: "#4fe0b0", ink: "#06251b" },
  { id: "sky", name: "天青", color: "#66b6f5", ink: "#061a2d" },
  { id: "violet", name: "紫藤", color: "#c09bf5", ink: "#1d102e" },
];

export const BGS: BgPreset[] = [
  { id: "ink", name: "深夜", ink: "#0b0d16", ink2: "#131726", raised: "#1d2335", line: "#2b3450" },
  { id: "black", name: "墨黑", ink: "#06070b", ink2: "#0d0f16", raised: "#171a22", line: "#262b38" },
  { id: "warm", name: "暖棕", ink: "#171310", ink2: "#211b16", raised: "#2c241d", line: "#3d332a" },
];

export type Appearance = { accent: string; bg: string };

export const DEFAULT_APPEARANCE: Appearance = { accent: "amber", bg: "ink" };

export function accentOf(id: string): AccentPreset {
  return ACCENTS.find((item) => item.id === id) ?? ACCENTS[0]!;
}

export function bgOf(id: string): BgPreset {
  return BGS.find((item) => item.id === id) ?? BGS[0]!;
}

export function cleanAppearance(raw: unknown): Appearance {
  if (!raw || typeof raw !== "object") return DEFAULT_APPEARANCE;
  const data = raw as { accent?: unknown; bg?: unknown };
  const accent = ACCENTS.some((item) => item.id === data.accent)
    ? String(data.accent)
    : DEFAULT_APPEARANCE.accent;
  const bg = BGS.some((item) => item.id === data.bg) ? String(data.bg) : DEFAULT_APPEARANCE.bg;
  return { accent, bg };
}

export function applyAppearance(appearance: Appearance): void {
  if (typeof document === "undefined") return;
  const accent = accentOf(appearance.accent);
  const bg = bgOf(appearance.bg);
  const root = document.documentElement;
  root.style.setProperty("--color-amber", accent.color);
  root.style.setProperty("--color-amber-ink", accent.ink);
  root.style.setProperty("--color-ink", bg.ink);
  root.style.setProperty("--color-ink-2", bg.ink2);
  root.style.setProperty("--color-raised", bg.raised);
  root.style.setProperty("--color-line", bg.line);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", bg.ink);
}
