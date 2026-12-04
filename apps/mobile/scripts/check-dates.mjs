/* Use case: Self-check for the phone app's calendar maths.
What it does: Asserts leap years, month lengths, weekdays, parsing, month moves, the month grid and the "compare a month" windows; run with node scripts/check-dates.mjs. */

import assert from "node:assert/strict";
import { addMonths, compareDays, daysInMonth, formatDay, isLeap, monthGrid, monthWindows, parseDay, weekdayOf } from "../src/date-values.ts";

assert.equal(isLeap(2024), true);
assert.equal(isLeap(1900), false);
assert.equal(isLeap(2000), true);
assert.equal(daysInMonth(2026, 2), 28);
assert.equal(daysInMonth(2024, 2), 29);
assert.equal(daysInMonth(2026, 12), 31);
assert.equal(weekdayOf(2026, 3, 3), 2);
assert.equal(weekdayOf(2000, 1, 1), 6);
assert.deepEqual(parseDay("2024-02-29"), { year: 2024, month: 2, day: 29 });
assert.equal(parseDay("2026-02-29"), null);
assert.equal(parseDay("2026-13-01"), null);
assert.equal(parseDay("2026-1-01"), null);
assert.equal(formatDay({ year: 2026, month: 3, day: 7 }), "2026-03-07");
assert.deepEqual(addMonths({ year: 2026, month: 1, day: 31 }, 1), { year: 2026, month: 2, day: 28 });
assert.deepEqual(addMonths({ year: 2026, month: 1, day: 15 }, -1), { year: 2025, month: 12, day: 15 });
assert.deepEqual(addMonths({ year: 2025, month: 11, day: 30 }, 14), { year: 2027, month: 1, day: 30 });
assert.equal(compareDays("2026-01-02", "2026-01-10"), -1);
assert.equal(compareDays("2026-01-10", "2026-01-10"), 0);
const grid = monthGrid(2026, 3);
assert.equal(grid.filter((d) => d === null).length, 0);
assert.equal(grid.length, 31);
assert.equal(monthGrid(2026, 2).filter((d) => d === null).length, 0);
assert.equal(monthGrid(2026, 4).filter((d) => d === null).length, 3);
assert.deepEqual(monthWindows("2026-03", "previous"), ["2026-02-01", "2026-02-28", "2026-03-01", "2026-03-31"]);
assert.deepEqual(monthWindows("2026-01", "previous"), ["2025-12-01", "2025-12-31", "2026-01-01", "2026-01-31"]);
assert.deepEqual(monthWindows("2024-02", "year"), ["2023-02-01", "2023-02-28", "2024-02-01", "2024-02-29"]);
assert.equal(monthWindows("2026-13", "year"), null);
assert.equal(monthWindows("2026-3", "year"), null);

console.log("date checks passed");
