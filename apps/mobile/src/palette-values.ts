/* Use case: The Osalytix phone app's "Ultramarine & Signal" colour palettes as plain data, checkable without React Native.
What it does: Lists every colour token for light and dark (from docs/design/direction-2026-12.md), the fixed chart order, the text/background pairs that must stay readable, and a WCAG contrast-ratio helper used by the self-check script. */

export const light = {
  bg: "#f3f5fb",
  surface: "#ffffff",
  surfaceRaised: "#ffffff",
  surfaceSunken: "#ebeef7",
  surfaceHover: "#e4e8f4",
  border: "#dce1ee",
  borderStrong: "#b9c1d6",
  text: "#0e1330",
  textSecondary: "#3a4263",
  textMuted: "#5a6283",
  primary: "#3730d9",
  primaryHover: "#2d26c2",
  onPrimary: "#ffffff",
  primaryText: "#3730d9",
  primarySubtle: "#e7e6ff",
  signal: "#ffd84d",
  onSignal: "#0e1330",
  success: "#08704f",
  successSubtle: "#ddf3ea",
  warning: "#9a5b00",
  warningSubtle: "#fff1d1",
  danger: "#c42b2b",
  dangerSubtle: "#fde4e2",
  rail: "#0e1330",
  onRail: "#ffffff",
  onRailMuted: "#b4b9d8",
  field: "#2b24c8",
  fieldSoft: "#3d36d8",
  onField: "#ffffff",
  onFieldMuted: "#d9d7ff",
  grid: "#e4e8f4",
  shadow: "#0e1330",
  scrim: "rgba(14,19,48,0.45)",
  glow: "rgba(255,255,255,0.08)",
};

export type Palette = typeof light;

export const dark: Palette = {
  bg: "#0a0d1e",
  surface: "#111530",
  surfaceRaised: "#171c3d",
  surfaceSunken: "#0d1126",
  surfaceHover: "#1c2245",
  border: "#262c52",
  borderStrong: "#3a4170",
  text: "#eceefb",
  textSecondary: "#c2c7e3",
  textMuted: "#9298bd",
  primary: "#5b52f5",
  primaryHover: "#6c64ff",
  onPrimary: "#ffffff",
  primaryText: "#a9a6ff",
  primarySubtle: "#24235a",
  signal: "#ffd84d",
  onSignal: "#0e1330",
  success: "#4fd1a0",
  successSubtle: "#0f3328",
  warning: "#ffc75a",
  warningSubtle: "#3a2c0b",
  danger: "#ff8a85",
  dangerSubtle: "#3f1a1e",
  rail: "#070a18",
  onRail: "#eceefb",
  onRailMuted: "#9298bd",
  field: "#1a1680",
  fieldSoft: "#2a25a3",
  onField: "#ffffff",
  onFieldMuted: "#c9c6ff",
  grid: "#262c52",
  shadow: "#000000",
  scrim: "rgba(0,0,0,0.6)",
  glow: "rgba(255,255,255,0.08)",
};

export const chart = {
  light: ["#4f46e5", "#f47230", "#00a88f", "#e2a100", "#d9488f", "#11823b", "#2e9be6", "#e5484d"],
  dark: ["#8b85ff", "#e46c30", "#0ea488", "#c48c08", "#e66aa6", "#2fa654", "#3a9ce0", "#ef6468"],
};

type Token = keyof Palette;

export const READABLE_PAIRS: [Token, Token][] = [
  ["text", "bg"],
  ["text", "surface"],
  ["text", "surfaceSunken"],
  ["text", "surfaceHover"],
  ["textSecondary", "surface"],
  ["textSecondary", "surfaceSunken"],
  ["text", "primarySubtle"],
  ["text", "successSubtle"],
  ["text", "dangerSubtle"],
  ["onFieldMuted", "fieldSoft"],
  ["textMuted", "bg"],
  ["textMuted", "surface"],
  ["textMuted", "surfaceSunken"],
  ["primaryText", "bg"],
  ["primaryText", "surface"],
  ["primaryText", "primarySubtle"],
  ["onPrimary", "primary"],
  ["onSignal", "signal"],
  ["success", "surface"],
  ["success", "successSubtle"],
  ["warning", "warningSubtle"],
  ["danger", "surface"],
  ["danger", "dangerSubtle"],
  ["onRail", "rail"],
  ["onRailMuted", "rail"],
  ["onField", "field"],
  ["onField", "fieldSoft"],
  ["onFieldMuted", "field"],
  ["signal", "field"],
  ["signal", "rail"],
];

function channel(value: number) {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string) {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new Error(`Not a #rrggbb colour: ${hex}`);
  const [r, g, b] = match.slice(1).map((part) => channel(parseInt(part, 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(foreground: string, background: string) {
  const [high, low] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}
