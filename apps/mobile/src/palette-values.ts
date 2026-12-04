/* Use case: The Osalytix phone app's light and dark colour palettes as plain data, checkable without React Native.
What it does: Lists every colour token for both schemes, the text/background pairs that must stay readable, and a WCAG contrast-ratio helper used by the self-check script. */

export const light = {
  field: "#0f3b2e",
  fieldSoft: "#1b5141",
  onField: "#f4ecd8",
  accent: "#0f3b2e",
  paper: "#f4ecd8",
  card: "#fffaf0",
  line: "#e2d6bb",
  pressed: "#efe5cc",
  track: "#ebe1c8",
  zebra: "#f8f0dc",
  ink: "#1d1a14",
  muted: "#6b6253",
  saffron: "#ff9f1c",
  saffronEdge: "#d97e00",
  onSaffron: "#1d1a14",
  saffronInk: "#8a4600",
  mint: "#a7dcc0",
  danger: "#a3361f",
  white: "#ffffff",
  shadow: "#3a2e10",
  scrim: "rgba(0,0,0,0.4)",
  glow: "rgba(255,255,255,0.07)",
};

export type Palette = typeof light;

export const dark: Palette = {
  field: "#0b2a21",
  fieldSoft: "#1b5141",
  onField: "#f4ecd8",
  accent: "#a7dcc0",
  paper: "#141c19",
  card: "#1d2925",
  line: "#34443e",
  pressed: "#26352f",
  track: "#2b3a34",
  zebra: "#19231f",
  ink: "#f1e9d6",
  muted: "#b3aa97",
  saffron: "#ff9f1c",
  saffronEdge: "#d97e00",
  onSaffron: "#1d1a14",
  saffronInk: "#ffb85c",
  mint: "#a7dcc0",
  danger: "#ff8a70",
  white: "#ffffff",
  shadow: "#000000",
  scrim: "rgba(0,0,0,0.6)",
  glow: "rgba(255,255,255,0.07)",
};

type Token = keyof Palette;

export const READABLE_PAIRS: [Token, Token][] = [
  ["ink", "paper"],
  ["ink", "card"],
  ["ink", "zebra"],
  ["ink", "pressed"],
  ["muted", "paper"],
  ["muted", "card"],
  ["accent", "paper"],
  ["accent", "card"],
  ["saffronInk", "paper"],
  ["saffronInk", "card"],
  ["danger", "card"],
  ["danger", "paper"],
  ["onSaffron", "saffron"],
  ["onField", "field"],
  ["onField", "fieldSoft"],
  ["mint", "field"],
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
