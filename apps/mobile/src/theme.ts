/* Use case: Holds the Osalytix phone app's colours, type, spacing and motion in one place, for dark and light.
What it does: Takes the oisol.ai palettes and gradients from palette-values.ts, swaps the shared colour object when the person picks system, light or dark, and switches type to the site's faces (Manrope headings and figures, DM Sans body, JetBrains Mono labels) once the bundled fonts have loaded (system faces otherwise). */

import { Platform, TextStyle } from "react-native";
import { chart, dark, gradient, light, Palette } from "./palette-values";

export type { Palette };

export type Scheme = "light" | "dark";
export type SchemeChoice = "system" | Scheme;

export const color: Palette = { ...dark };
export let scheme: Scheme = "dark";

export function applyScheme(next: Scheme) {
  scheme = next;
  Object.assign(color, next === "dark" ? dark : light);
}

export const chartColors = () => (scheme === "dark" ? chart.dark : chart.light);
export const gradientText = () => (scheme === "dark" ? gradient.text.dark : gradient.text.light);
export { gradient };

export const BRAND_FONTS = {
  "Manrope-SemiBold": require("../assets/fonts/Manrope-SemiBold.ttf"),
  "Manrope-Bold": require("../assets/fonts/Manrope-Bold.ttf"),
  "Manrope-ExtraBold": require("../assets/fonts/Manrope-ExtraBold.ttf"),
  "DMSans-Regular": require("../assets/fonts/DMSans-Regular.ttf"),
  "DMSans-Medium": require("../assets/fonts/DMSans-Medium.ttf"),
  "DMSans-SemiBold": require("../assets/fonts/DMSans-SemiBold.ttf"),
  "JetBrainsMono-Medium": require("../assets/fonts/JetBrainsMono-Medium.ttf"),
};

const systemMono = Platform.select({ ios: "Menlo", default: "monospace" });

export const font: {
  heading: TextStyle;
  headingSemi: TextStyle;
  display: TextStyle;
  body: TextStyle;
  medium: TextStyle;
  semi: TextStyle;
  label: TextStyle;
  mono: string | undefined;
} = {
  heading: { fontWeight: "800" },
  headingSemi: { fontWeight: "700" },
  display: { fontWeight: "600" },
  body: {},
  medium: { fontWeight: "500" },
  semi: { fontWeight: "600" },
  label: { fontFamily: systemMono, fontWeight: "500", textTransform: "uppercase", letterSpacing: 1.4 },
  mono: systemMono,
};

export function applyBrandFonts() {
  font.heading = { fontFamily: "Manrope-ExtraBold" };
  font.headingSemi = { fontFamily: "Manrope-Bold" };
  font.display = { fontFamily: "Manrope-SemiBold" };
  font.body = { fontFamily: "DMSans-Regular" };
  font.medium = { fontFamily: "DMSans-Medium" };
  font.semi = { fontFamily: "DMSans-SemiBold" };
  font.label = { fontFamily: "JetBrainsMono-Medium", textTransform: "uppercase", letterSpacing: 1.4 };
  font.mono = "JetBrainsMono-Medium";
}

export const motion = { fast: 140, base: 220, slow: 360 };

export const space = (n: number) => n * 4;
