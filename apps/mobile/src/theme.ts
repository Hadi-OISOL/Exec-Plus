/* Use case: Holds the Osalytix phone app's colours, type and spacing in one place, for light and dark.
What it does: Defines the receipt palette (field green, paper, saffron, ink) in a light and a dark version, and swaps the shared colour object when the person picks system, light or dark. */

import { Platform } from "react-native";

const light = {
  field: "#0f3b2e",
  fieldSoft: "#1b5141",
  onField: "#f4ecd8",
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
  saffronInk: "#8a4600",
  mint: "#a7dcc0",
  danger: "#a3361f",
  white: "#ffffff",
  shadow: "#3a2e10",
  scrim: "rgba(0,0,0,0.4)",
  glow: "rgba(255,255,255,0.07)",
};

export type Palette = typeof light;

const dark: Palette = {
  field: "#0b2a21",
  fieldSoft: "#1b5141",
  onField: "#f4ecd8",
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
  saffronInk: "#ffb85c",
  mint: "#a7dcc0",
  danger: "#ff8a70",
  white: "#ffffff",
  shadow: "#000000",
  scrim: "rgba(0,0,0,0.6)",
  glow: "rgba(255,255,255,0.07)",
};

export type Scheme = "light" | "dark";
export type SchemeChoice = "system" | Scheme;

export const color: Palette = { ...light };
export let scheme: Scheme = "light";

export function applyScheme(next: Scheme) {
  scheme = next;
  Object.assign(color, next === "dark" ? dark : light);
}

export const font = {
  serif: Platform.select({ ios: "Georgia", default: "serif" }),
  mono: Platform.select({ ios: "Menlo", default: "monospace" }),
};

export const space = (n: number) => n * 4;
