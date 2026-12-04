/* Use case: Holds the Osalytix phone app's colours, type and spacing in one place, for light and dark.
What it does: Takes the light and dark receipt palettes from palette-values.ts and swaps the shared colour object when the person picks system, light or dark. */

import { Platform } from "react-native";
import { dark, light, Palette } from "./palette-values";

export type { Palette };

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
