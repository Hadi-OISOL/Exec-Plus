/* Use case: Self-check for the staff console's alert-limit conversion.
What it does: Asserts basis points and typed percentages convert both ways exactly; run with node scripts/check-admin.mjs. */

import assert from "node:assert/strict";
import { percentOf, pointsOf } from "../src/admin-values.ts";

assert.equal(percentOf(0), "0.00");
assert.equal(percentOf(250), "2.50");
assert.equal(percentOf(10_000), "100.00");
assert.equal(percentOf(7), "0.07");
assert.equal(pointsOf("2.5"), 250);
assert.equal(pointsOf("2.50"), 250);
assert.equal(pointsOf(" 0.07 "), 7);
assert.equal(pointsOf("100"), 10_000);
assert.equal(pointsOf("100.01"), null);
assert.equal(pointsOf("1.234"), null);
assert.equal(pointsOf("-1"), null);
assert.equal(pointsOf("abc"), null);
assert.equal(pointsOf(percentOf(1234)), 1234);

console.log("admin checks passed");
