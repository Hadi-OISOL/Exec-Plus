/* Use case: Gives every kit chart one shared light and dark appearance.
What it does: Supplies the validated Osalytix palette (blue, teal, orange, sky, magenta, amber, violet, green; checked with the dataviz validator in both modes) as fallbacks and resolves the page's design tokens (--chart-1…8, then --color-text, --color-text-muted, --color-border, --color-surface) at render time, including an orange → surface → blue diverging ramp mixed from those tokens. */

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
  series: ["#2f6bff", "#038f81", "#f47230", "#0284d6", "#e24d8b", "#e09a00", "#7c5cff", "#0a8a2f"],
  ink: "#0b1a3d", muted: "#55627d", grid: "#e2e7f1", surface: "#ffffff", other: "#9aa6bf",
  font: "DM Sans, system-ui, sans-serif",
  diverging: ["#f47230", "#f8a57b", "#fcd8c6", "#ffffff", "#c9d8ff", "#83a6ff", "#2f6bff"],
};
const dark: ChartTokens = {
  series: ["#4d8dff", "#03ad9c", "#e76624", "#1f9cf0", "#e8609c", "#d28e05", "#9a84ff", "#2fa64c"],
  ink: "#eaf0ff", muted: "#9aa9c7", grid: "#1a2546", surface: "#0c1530", other: "#5b6a8f",
  font: light.font,
  diverging: ["#e76624", "#94431f", "#4a2c27", "#0c1530", "#1c2f66", "#3460b8", "#4d8dff"],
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
    const [negative, positive] = [series[2], series[0]];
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
