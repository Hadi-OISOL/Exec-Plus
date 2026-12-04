/* Use case: Converts incident alert rate limits between what staff type and what the API stores.
What it does: Turns basis points into a two-decimal percentage and parses a typed percentage back into whole basis points without floating-point rounding. */

export function percentOf(points: number) {
  return `${Math.floor(points / 100)}.${String(points % 100).padStart(2, "0")}`;
}

export function pointsOf(percent: string) {
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(percent.trim());
  if (!match) return null;
  const points = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return points <= 10_000 ? points : null;
}
