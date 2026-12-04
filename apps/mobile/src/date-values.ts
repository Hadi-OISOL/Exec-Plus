/* Use case: Calendar maths for the phone app's date picker and date shortcuts.
What it does: Parses and formats YYYY-MM-DD days, counts days in a month, finds the weekday a month starts on, moves months with day clamping and builds the "compare a month" date windows. */

export type Day = { year: number; month: number; day: number };

const pad = (n: number) => String(n).padStart(2, "0");

export const isLeap = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

export function daysInMonth(year: number, month: number) {
  return [31, isLeap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

export function weekdayOf(year: number, month: number, day: number) {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function formatDay(value: Day) {
  return `${String(value.year).padStart(4, "0")}-${pad(value.month)}-${pad(value.day)}`;
}

export function parseDay(text: string): Day | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function addMonths(value: Day, count: number): Day {
  const index = value.year * 12 + (value.month - 1) + count;
  const year = Math.floor(index / 12);
  const month = index - year * 12 + 1;
  return { year, month, day: Math.min(value.day, daysInMonth(year, month)) };
}

export const compareDays = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function monthGrid(year: number, month: number): (number | null)[] {
  const blanks: null[] = Array(weekdayOf(year, month, 1)).fill(null);
  const days = Array.from({ length: daysInMonth(year, month) }, (_, i) => i + 1);
  return [...blanks, ...days];
}

export function monthWindows(month: string, against: "previous" | "year") {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return null;
  const year = Number(match[1]);
  const current = Number(match[2]);
  if (current < 1 || current > 12) return null;
  const [y, m] = against === "year" ? [year - 1, current] : current === 1 ? [year - 1, 12] : [year, current - 1];
  return [`${y}-${pad(m)}-01`, `${y}-${pad(m)}-${pad(daysInMonth(y, m))}`, `${year}-${pad(current)}-01`, `${year}-${pad(current)}-${pad(daysInMonth(year, current))}`];
}
