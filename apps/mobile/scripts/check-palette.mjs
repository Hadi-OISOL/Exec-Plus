/* Use case: Self-check that the phone app's light and dark palettes stay readable.
What it does: Asserts the contrast helper against known values, that every listed text/background pair reaches WCAG AA (4.5:1) in both schemes, that white labels stay readable on every action-gradient stop and that gradient headline text (large text only, 3:1) stays readable on the header field. Run: node scripts/check-palette.mjs */

import assert from "node:assert/strict";
import { READABLE_PAIRS, contrast, dark, gradient, light } from "../src/palette-values.ts";

assert.equal(Math.round(contrast("#000000", "#ffffff") * 100) / 100, 21);
assert.equal(contrast("#777777", "#777777"), 1);
assert.equal(contrast("#123456", "#fedcba"), contrast("#fedcba", "#123456"));

const failures = [];
for (const [name, palette] of [["light", light], ["dark", dark]]) {
  for (const [text, background] of READABLE_PAIRS) {
    const ratio = contrast(palette[text], palette[background]);
    if (ratio < 4.5) failures.push(`${name}: ${text} on ${background} = ${ratio.toFixed(2)}`);
  }
}
for (const stop of gradient.action) {
  const ratio = contrast("#ffffff", stop);
  if (ratio < 4.5) failures.push(`white on action gradient ${stop} = ${ratio.toFixed(2)}`);
}
for (const [name, stops] of [["dark", gradient.text.dark], ["light", gradient.text.light]]) {
  for (const stop of stops) {
    const ratio = contrast(stop, name === "dark" ? dark.field : light.field);
    if (ratio < 3) failures.push(`${name} large gradient text ${stop} = ${ratio.toFixed(2)}`);
  }
}
assert.deepEqual(failures, [], `Low contrast:\n${failures.join("\n")}`);
console.log("palette checks passed");
