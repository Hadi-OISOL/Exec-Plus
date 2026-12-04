/* Use case: Holds the Osalytix phone app's colours, type, spacing and motion in one place, for light and dark.
What it does: Takes the "Ultramarine & Signal" palettes from palette-values.ts, swaps the shared colour object when the person picks system, light or dark, and switches headings to Bricolage Grotesque once the bundled font has loaded (system bold otherwise). */

import { Platform, TextStyle } from "react-native";
import { chart, dark, light, Palette } from "./palette-values";

export type { Palette };

export type Scheme = "light" | "dark";
export type SchemeChoice = "system" | Scheme;

export const color: Palette = { ...light };
export let scheme: Scheme = "light";

export function applyScheme(next: Scheme) {
  scheme = next;
  Object.assign(color, next === "dark" ? dark : light);
}

export const chartColors = () => (scheme === "dark" ? chart.dark : chart.light);

export const DISPLAY_FONTS = {
  "Bricolage-Bold": require("../assets/fonts/BricolageGrotesque-Bold.ttf"),
  "Bricolage-SemiBold": require("../assets/fonts/BricolageGrotesque-SemiBold.ttf"),
};

export const font: { heading: TextStyle; headingSemi: TextStyle; mono: string | undefined } = {
  heading: { fontWeight: "800" },
  headingSemi: { fontWeight: "700" },
  mono: Platform.select({ ios: "Menlo", default: "monospace" }),
};

export function applyDisplayFont() {
  font.heading = { fontFamily: "Bricolage-Bold" };
  font.headingSemi = { fontFamily: "Bricolage-SemiBold" };
}

export const motion = { fast: 140, base: 220, slow: 360 };

export const space = (n: number) => n * 4;
