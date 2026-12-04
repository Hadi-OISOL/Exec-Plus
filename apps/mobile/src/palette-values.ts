/* Use case: The Osalytix phone app's colour palettes, taken from the oisol.ai/osalytix site, as plain data checkable without React Native.
What it does: Lists every colour token for dark (the site's navy look) and light, the blue → sky → teal gradients, the chart colours (checked with the dataviz palette validator), the text/background pairs that must stay readable, and a WCAG contrast-ratio helper used by the self-check script. */

export const dark = {
  bg: "#0a1226",
  surface: "#0c1530",
  surfaceRaised: "#111c3a",
  surfaceSunken: "#081022",
  surfaceHover: "#1b233c",
  border: "#1f2841",
  borderStrong: "#2e364d",
  text: "#eaf0ff",
  textSecondary: "#c3cde6",
  textMuted: "#9aa9c7",
  primary: "#2556e6",
  primaryHover: "#1a4fd6",
  onPrimary: "#ffffff",
  primaryText: "#5aa9ff",
  primarySubtle: "#0b284d",
  signal: "#1fb0ff",
  onSignal: "#060b1a",
  success: "#34d399",
  successSubtle: "#0d2c3b",
  warning: "#f5b84a",
  warningSubtle: "#2d2c34",
  danger: "#f87171",
  dangerSubtle: "#2d2239",
  rail: "#070d1f",
  onRail: "#eaf0ff",
  onRailMuted: "#9aa9c7",
  field: "#060b1a",
  fieldSoft: "#0d1731",
  onField: "#eaf0ff",
  onFieldMuted: "#9aa9c7",
  grid: "#1f2841",
  shadow: "#000000",
  scrim: "rgba(2,6,16,0.66)",
  glow: "rgba(255,255,255,0.06)",
  sky: "#029bfc",
  teal: "#03ad9c",
};

export type Palette = typeof dark;

export const light: Palette = {
  bg: "#f5f7fc",
  surface: "#ffffff",
  surfaceRaised: "#ffffff",
  surfaceSunken: "#eef2fa",
  surfaceHover: "#e8edf7",
  border: "#e2e7f1",
  borderStrong: "#d3dbea",
  text: "#0b1a3d",
  textSecondary: "#33405e",
  textMuted: "#55627d",
  primary: "#2556e6",
  primaryHover: "#1a4fd6",
  onPrimary: "#ffffff",
  primaryText: "#1a4fd6",
  primarySubtle: "#e6eeff",
  signal: "#1a4fd6",
  onSignal: "#ffffff",
  success: "#047857",
  successSubtle: "#e0f4ec",
  warning: "#9a5b00",
  warningSubtle: "#fff1d1",
  danger: "#c62828",
  dangerSubtle: "#fde4e2",
  rail: "#ffffff",
  onRail: "#0b1a3d",
  onRailMuted: "#55627d",
  field: "#eef2fa",
  fieldSoft: "#e2e7f1",
  onField: "#0b1a3d",
  onFieldMuted: "#55627d",
  grid: "#e2e7f1",
  shadow: "#0b1a3d",
  scrim: "rgba(11,26,61,0.42)",
  glow: "rgba(47,107,255,0.07)",
  sky: "#0284d6",
  teal: "#037a6f",
};

export const gradient = {
  brand: ["#2f6bff", "#029bfc", "#03ad9c"],
  action: ["#2556e6", "#0277c2", "#047f73"],
  text: { dark: ["#4d8dff", "#1fb0ff", "#2dd4bf"], light: ["#1a4fd6", "#0284d6", "#038f81"] },
};

export const chart = {
  dark: { series: "#2f8cff", second: "#03ad9c", negative: "#e8713a" },
  light: { series: "#2f6bff", second: "#03917f", negative: "#d4561b" },
};

type Token = { [K in keyof Palette]: Palette[K] extends string ? K : never }[keyof Palette];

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
  ["onPrimary", "primaryHover"],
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
  ["signal", "surface"],
  ["teal", "field"],
  ["teal", "surface"],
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
