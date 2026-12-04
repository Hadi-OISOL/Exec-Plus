> **File use case:** The single source of truth for the December 2026 Osalytix visual direction.
> **What it does:** Names the concept and lists portable tokens (hex, px, ms) for colour, type, spacing, radii, elevation, motion, charts and component rules, so the web app and the React Native phone app look like one product.

# Osalytix direction — "Ultramarine & Signal" (December 2026)

Replaces the November "receipt" direction (paper, green field, saffron, Fraunces,
torn edges, stamps). None of those devices remain.

## Concept

Osalytix is a precision instrument for business data: you ask, a read-only engine
measures, and the answer comes back with its working. The look is a bright, cool
instrument bench in light mode and a deep night console in dark mode.

- **Ultramarine** carries structure and action: the hero field, primary buttons,
  links, focus, the first chart series.
- **Signal yellow** is a highlighter, and only a highlighter: it marks the one figure
  the engine just computed (hero answer, active navigation marker, the "verified"
  moment). It is never a button fill or a large surface.
- **The trace** is the memorable detail: a thin ultramarine line with small nodes that
  links an answer back to its dataset, query and rows. On the landing it draws once;
  in the app it appears as the left rule and "Verified" chip of answer cards.

Everything else stays quiet: white surfaces, cool greys, one display face used with
intent, Inter for work.

## Colour tokens

Text contrast checked with WCAG relative luminance; all text pairs are at least 4.5:1.

| Role | Light | Dark | Notes |
| --- | --- | --- | --- |
| `bg` (canvas) | `#F3F5FB` | `#0A0D1E` | app background |
| `surface` | `#FFFFFF` | `#111530` | cards, panels, inputs |
| `surfaceRaised` | `#FFFFFF` | `#171C3D` | menus, popovers |
| `surfaceSunken` | `#EBEEF7` | `#0D1126` | table heads, wells |
| `surfaceHover` | `#E4E8F4` | `#1C2245` | hover fill |
| `border` | `#DCE1EE` | `#262C52` | hairlines |
| `borderStrong` | `#B9C1D6` | `#3A4170` | inputs, dividers that matter |
| `text` | `#0E1330` | `#ECEEFB` | 16.7:1 / 16.7:1 on bg |
| `textSecondary` | `#3A4263` | `#C2C7E3` | 9.0:1 / 10.7:1 |
| `textMuted` | `#5A6283` | `#9298BD` | 5.5:1 / 6.4:1 |
| `primary` (fill) | `#3730D9` | `#5B52F5` | white text 8.0:1 / 5.3:1 |
| `primaryHover` | `#2D26C2` | `#6C64FF` | |
| `onPrimary` | `#FFFFFF` | `#FFFFFF` | |
| `primaryText` (links) | `#3730D9` | `#A9A6FF` | 7.5:1 / 8.8:1 on bg |
| `primarySubtle` | `#E7E6FF` | `#24235A` | selected rows, focus halo |
| `signal` | `#FFD84D` | `#FFD84D` | highlighter; ink text on it 13.2:1 |
| `onSignal` | `#0E1330` | `#0E1330` | |
| `success` / `successSubtle` | `#08704F` / `#DDF3EA` | `#4FD1A0` / `#0F3328` | verified, done |
| `warning` / `warningSubtle` | `#9A5B00` / `#FFF1D1` | `#FFC75A` / `#3A2C0B` | |
| `danger` / `dangerSubtle` | `#C42B2B` / `#FDE4E2` | `#FF8A85` / `#3F1A1E` | |
| `rail` (app navigation) | `#0E1330` | `#070A18` | white text |
| `onRail` / `onRailMuted` | `#FFFFFF` / `#B4B9D8` | `#ECEEFB` / `#9298BD` | |
| `field` (landing hero) | `#2B24C8` | `#1A1680` | white 9.6:1, signal 6.9:1 |
| `focusRing` | `#3730D9` | `#A9A6FF` | 2px, 2px offset |

## Typography

| Face | Role | Licence | Self-hosted file |
| --- | --- | --- | --- |
| Bricolage Grotesque (variable: wght 200–800, wdth 75–100, opsz 12–96) | display: page titles, section titles, big numbers on the public site | SIL OFL 1.1 | `apps/web/src/app/fonts/BricolageGrotesque-Variable.woff2` |
| Inter 4.1 (variable) | everything you read or operate: body, labels, tables, app numbers | SIL OFL 1.1 | `apps/web/src/app/fonts/InterVariable.woff2` |
| IBM Plex Mono Regular | code only: generated SQL / query text | SIL OFL 1.1 | `apps/web/src/app/fonts/IBMPlexMono-Regular.woff2` |

Numbers in tables, KPIs and prices use Inter with `tabular-nums`. Display headings use
weight 700, `letter-spacing: -0.03em` at 40 px and above, `-0.02em` below. Sentence case
everywhere; no all-caps labels.

| Token | Size / line height (px) | Weight | Face |
| --- | --- | --- | --- |
| `heroDisplay` | 44–84 / 0.98× (fluid) | 700 | Bricolage |
| `display` | 48 / 52 | 700 | Bricolage |
| `h1` | 32 / 38 (site) · 26 / 32 (app) | 700 / 650 | Bricolage |
| `h2` | 24 / 30 (site) · 18 / 24 (app) | 650 | Bricolage (site) / Inter (app) |
| `h3` | 18 / 24 (site) · 15 / 20 (app) | 600 | Inter |
| `bodyLg` | 18 / 28 (site) · 16 / 24 (app) | 400 | Inter |
| `body` | 16 / 24 (site) · 14 / 21 (app) | 400 | Inter |
| `small` | 13 / 18 | 450 | Inter |
| `caption` | 12 / 16 | 500 | Inter |
| `kpi` | 32 / 36 | 650 | Inter, tabular |

Phone app: use the app column; minimum body 15 px.

## Spacing, radii, elevation

- Spacing scale (px): 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 96, 128.
- Radii (px): `xs` 4 (chips inside text), `sm` 8 (inputs, small buttons), `md` 10
  (buttons), `lg` 14 (cards), `xl` 20 (panels, product windows), `full` 999 (avatars,
  status pills). Nested surfaces follow outer = inner + padding.
- Touch targets: 44 × 44 px minimum.
- Elevation (light): `e1` `0 1px 2px rgba(14,19,48,0.06)` + 1 px `border`;
  `e2` `0 10px 30px -12px rgba(14,19,48,0.22)`; `e3` `0 30px 60px -20px rgba(14,19,48,0.35)`.
  Dark uses the same offsets with `rgba(0,0,0,0.5)` and relies more on `border`.

## Motion

| Token | Value |
| --- | --- |
| `fast` | 140 ms — hover, press, colour |
| `base` | 220 ms — open, expand, tabs |
| `slow` | 360 ms — panels entering |
| `easeOut` | `cubic-bezier(0.22, 1, 0.36, 1)` |
| `easeIn` (exits) | `cubic-bezier(0.4, 0, 1, 1)`, exits 120 ms |
| press | `scale(0.98)` on buttons |

One orchestrated moment only: the landing hero answer assembles once (question types,
bars grow, the figure gets its yellow highlight, the trace draws to the query). All
other motion responds to the person. `prefers-reduced-motion: reduce` shows final states
instantly. Never `transition: all`.

## Chart palette

Validated with the dataviz validator (lightness band, chroma, CVD ΔE ≥ 8 adjacent,
normal-vision ΔE ≥ 15). Fixed order, never cycled; past eight, fold into "Other".

| Slot | Light (on `#FFFFFF`) | Dark (on `#111530`) |
| --- | --- | --- |
| 1 indigo | `#4F46E5` | `#8B85FF` |
| 2 orange | `#F47230` | `#E46C30` |
| 3 teal | `#00A88F` | `#0EA488` |
| 4 amber | `#E2A100` | `#C48C08` |
| 5 pink | `#D9488F` | `#E66AA6` |
| 6 green | `#11823B` | `#2FA654` |
| 7 sky | `#2E9BE6` | `#3A9CE0` |
| 8 red | `#E5484D` | `#EF6468` |

Light slots 2 and 4 are under 3:1 against white, so those charts keep direct labels or
the table view. Grid `#E4E8F4` / `#262C52`; axis text uses `textMuted`. Diverging:
orange (negative) → surface → indigo (positive). Sequential: indigo, light to dark.

## Component rules

- **Buttons:** primary = ultramarine fill, white text, radius 10, 44 px high; secondary =
  surface with `borderStrong`; quiet = text-only in `primaryText`. One primary per view.
- **Inputs:** white fill, `borderStrong`, radius 8, 44 px; focus = `primary` border plus
  3 px `primarySubtle` halo; labels above, always visible.
- **Cards:** surface + 1 px border + `e1`; radius 14. No cards inside cards; use dividers.
- **Answer cards:** 3 px ultramarine left rule (the trace), a green "Verified" chip with a
  check icon when the server double-checked the number, exact values in Inter tabular.
- **Navigation rail:** `rail` background, white labels, active item = 8 % white fill with
  a 3 px signal-yellow marker on the left.
- **Tables:** sunken header, 1 px rows, tabular numbers, right-aligned numeric columns.
- **Empty / loading / error:** one sentence on what happened, one action. Loading uses a
  calm shimmer on the real layout shape (disabled under reduced motion).
- **Status:** colour plus icon plus words; never colour alone.
- **Legal and draft notices:** `warningSubtle` banner with a bold first phrase.
