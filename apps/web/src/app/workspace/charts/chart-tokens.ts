/* Use case: Gives every kit chart one shared light and dark appearance.
What it does: Supplies the validated ultramarine palette (indigo, orange, teal, amber, pink, green, sky, red) as fallbacks and resolves the page's design tokens (--chart-1…8, then --color-text, --color-text-muted, --color-border, --color-surface) at render time, including an orange → surface → indigo diverging ramp mixed from those tokens. */

export type ChartTokens = {
  series: string[];
  ink: string;
  muted: string;
  grid: string;
  surface: string;
  font: string;
  other: string;
  diverging: string[];
};

const light: ChartTokens = {
  series: ["#4f46e5", "#f47230", "#00a88f", "#e2a100", "#d9488f", "#11823b", "#2e9be6", "#e5484d"],
  ink: "#0e1330", muted: "#5a6283", grid: "#e4e8f4", surface: "#ffffff", other: "#9aa1bd",
  font: "Inter, system-ui, sans-serif",
  diverging: ["#f47230", "#f8a57b", "#fcd8c6", "#ffffff", "#cbc8fa", "#8d87ef", "#4f46e5"],
};
const dark: ChartTokens = {
  series: ["#8b85ff", "#e46c30", "#0ea488", "#c48c08", "#e66aa6", "#2fa654", "#3a9ce0", "#ef6468"],
  ink: "#eceefb", muted: "#9298bd", grid: "#262c52", surface: "#111530", other: "#5d6390",
  font: light.font,
  diverging: ["#e46c30", "#9a4a2e", "#4f2e2c", "#111530", "#33336f", "#5f5bb8", "#8b85ff"],
};

export function defaultTokens(isDark: boolean): ChartTokens {
  return isDark ? dark : light;
}

const sentinel = "rgb(1, 2, 3)";

export function readTokens(element: HTMLElement, isDark: boolean): ChartTokens {
  const base = defaultTokens(isDark);
  const probe = document.createElement("span");
  probe.hidden = true;
  element.appendChild(probe);
  const compute = (expression: string, fallback: string) => {
    probe.style.color = expression;
    const value = getComputedStyle(probe).color;
    return value && value !== sentinel && /^(rgb|#|color\()/.test(value) ? value : fallback;
  };
  const resolve = (name: string, fallback: string, token = "") => compute(token ? `var(${name}, var(${token}, ${sentinel}))` : `var(${name}, ${sentinel})`, fallback);
  const channels = (color: string) => color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/)?.slice(1, 4).map(Number) ?? null;
  const mix = (color: string, share: number, surface: string, fallback: string) => {
    const [from, to] = [channels(color), channels(surface)];
    return from && to ? `rgb(${from.map((value, index) => Math.round(value * share / 100 + to[index] * (1 - share / 100))).join(", ")})` : fallback;
  };
  try {
    const series = base.series.map((color, index) => resolve(`--chart-${index + 1}`, color));
    const surface = resolve("--chart-surface", base.surface, "--color-surface");
    const [negative, positive] = [series[1], series[0]];
    return {
      ...base,
      series,
      surface,
      ink: resolve("--chart-ink", base.ink, "--color-text"),
      muted: resolve("--chart-muted", base.muted, "--color-text-muted"),
      grid: resolve("--chart-grid", base.grid, "--color-border"),
      font: getComputedStyle(element).fontFamily || base.font,
      diverging: [negative, mix(negative, 60, surface, base.diverging[1]), mix(negative, 28, surface, base.diverging[2]), surface, mix(positive, 28, surface, base.diverging[4]), mix(positive, 60, surface, base.diverging[5]), positive],
    };
  } finally {
    probe.remove();
  }
}
