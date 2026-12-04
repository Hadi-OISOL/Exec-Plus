/* Use case: Self-check that the phone app's light and dark palettes stay readable.
What it does: Asserts the contrast helper against known values and that every listed text/background pair reaches WCAG AA (4.5:1) in both schemes. Run: node scripts/check-palette.mjs */

import assert from "node:assert/strict";
import { READABLE_PAIRS, contrast, dark, light } from "../src/palette-values.ts";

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
assert.deepEqual(failures, [], `Low contrast:\n${failures.join("\n")}`);
console.log("palette checks passed");
