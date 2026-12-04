/* Use case: The Osalytix mark and the line icons of the oisol.ai site, drawn natively in the phone app.
What it does: Renders the owner's Osalytix icon (ink and ring colours follow the theme like the site's --logo-ink/--bg) and a small set of 24px, stroke-2, round-cap line icons copied from the site's sprite plus a few drawn in the same style. */

import { ReactElement } from "react";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";

const RING =
  "M299.4 112.8 L289.0 104.3 L278.0 96.8 L266.2 90.3 L254.0 84.9 L241.3 80.6 L228.3 77.6 L215.0 75.7 L201.7 75.0 L188.3 75.5 L175.1 77.3 L162.0 80.3 L149.3 84.4 L137.0 89.7 L125.2 96.0 L114.1 103.5 L103.7 111.8 L94.0 121.2 L85.3 131.3 L77.6 142.2 L70.8 153.7 L65.1 165.9 L60.6 178.4 L57.2 191.4 L55.0 204.6 L54.1 217.9 L54.3 231.3 L55.8 244.6 L58.4 257.7 L62.2 270.5 L67.2 283.0 L73.3 294.9 L80.5 306.2 L88.6 316.8 L97.7 326.6 L107.7 335.6 L118.4 343.6 L129.8 350.6 L141.8 356.5 L154.2 361.4 L167.1 365.0 L180.2 367.5 L193.6 368.8 L206.9 368.9 L220.3 367.7 L233.4 365.4 L246.3 361.8 L258.9 357.1 L270.9 351.3 L282.4 344.4 L293.2 336.5 L303.2 327.7 L312.4 317.9 L320.7 307.4 L327.9 296.2 L334.1 284.3 L339.3 272.0 L343.2 259.2 L346.0 246.1 L347.6 232.8 L348.0 219.4 L328.1 219.8 L329.0 231.4 L328.6 243.2 L327.0 254.9 L324.2 266.5 L320.2 277.8 L314.9 288.6 L308.6 298.8 L301.2 308.3 L292.8 316.9 L283.6 324.6 L273.6 331.2 L263.0 336.7 L252.0 341.1 L240.7 344.3 L229.1 346.2 L217.5 347.0 L206.0 346.6 L194.8 345.0 L183.8 342.3 L173.4 338.6 L163.4 334.0 L154.1 328.5 L145.5 322.3 L137.6 315.3 L130.5 307.8 L124.2 299.8 L118.7 291.4 L114.0 282.7 L110.2 273.8 L107.3 264.7 L105.1 255.6 L103.7 246.4 L103.0 237.3 L103.1 228.2 L104.0 219.3 L105.4 210.6 L107.6 202.1 L110.4 193.9 L113.7 185.9 L117.7 178.3 L122.2 171.0 L127.2 164.1 L132.7 157.6 L138.7 151.5 L145.2 145.9 L152.1 140.8 L159.5 136.2 L167.2 132.1 L175.3 128.6 L183.7 125.7 L192.5 123.5 L201.5 121.9 L210.7 121.1 L220.1 121.1 L229.6 121.8 L239.1 123.4 L248.6 125.8 L258.1 129.1 L267.3 133.3 L276.3 138.4 Z";

export function Mark({ size = 28, ink, ring }: { size?: number; ink: string; ring: string }) {
  return (
    <Svg width={size} height={size * (330 / 335)} viewBox="50 60 335 330" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={RING} fill={ink} />
      <Path d="M92.0 306.0 C98.0 309.3 115.8 321.8 128.0 326.0 C140.2 330.2 152.3 332.3 165.0 331.0 C177.7 329.7 197.5 320.2 204.0 318.0" fill="none" stroke={ink} strokeWidth={16} strokeLinecap="round" />
      <Path
        d="M96.0 325.0 C104.2 329.5 128.0 347.2 145.0 352.0 C162.0 356.8 180.5 357.0 198.0 354.0 C215.5 351.0 234.5 344.2 250.0 334.0 C265.5 323.8 279.2 308.7 291.0 293.0 C302.8 277.3 312.7 258.5 321.0 240.0 C329.3 221.5 336.0 202.2 341.0 182.0 C346.0 161.8 349.3 129.5 351.0 119.0"
        fill="none"
        stroke="#03ad9c"
        strokeWidth={20}
        strokeLinecap="round"
      />
      <Path d="M325 109 L367 84 L375 132 Z" fill="#03ad9c" stroke="#03ad9c" strokeWidth={3} strokeLinejoin="round" />
      <Path d="M298.0 172.0 C296.8 180.0 295.7 205.0 291.0 220.0 C286.3 235.0 278.2 250.3 270.0 262.0 C261.8 273.7 246.7 285.3 242.0 290.0" fill="none" stroke="#03ad9c" strokeWidth={17} strokeLinecap="round" />
      <Path d="M118.0 281.0 C124.5 283.5 143.3 295.0 157.0 296.0 C170.7 297.0 188.5 292.7 200.0 287.0 C211.5 281.3 219.7 269.8 226.0 262.0 C232.3 254.2 236.0 243.7 238.0 240.0" fill="none" stroke="#029bfc" strokeWidth={17} strokeLinecap="round" />
      <Circle cx={98.5} cy={271.5} r={35} fill={ring} />
      <Circle cx={98.5} cy={271.5} r={26} fill={ink} />
      <Circle cx={240} cy={232} r={22} fill="#029bfc" />
      <Circle cx={221} cy={308} r={27} fill={ring} />
      <Circle cx={221} cy={308} r={19} fill="#029bfc" />
      <Circle cx={300} cy={160} r={22} fill="#03ad9c" />
    </Svg>
  );
}

const line = (d: string) => <Path d={d} />;

const ICONS = {
  menu: line("M4 6h16M4 12h16M4 18h10"),
  plus: line("M12 5v14M5 12h14"),
  edit: line("M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4ZM13.5 6.5l4 4"),
  arrow: line("M5 12h14m-6-6 6 6-6 6"),
  chev: line("m6 9 6 6 6-6"),
  check: line("m5 12.5 4.5 4.5L19 7.5"),
  spark: line("M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2Z"),
  chat: (
    <>
      {line("M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z")}
      {line("M9 11h.01M12 11h.01M15 11h.01")}
    </>
  ),
  chart: line("M3 20h4v-5H3zM10 20h4V10h-4zM17 20h4V4h-4z"),
  trend: line("M3 17l6-6 4 4 8-8M15 7h6v6"),
  alert: (
    <>
      {line("M12 3 2 20h20L12 3Z")}
      {line("M12 10v4M12 17h.01")}
    </>
  ),
  target: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Circle cx={12} cy={12} r={5} />
      <Circle cx={12} cy={12} r={1.5} />
    </>
  ),
  sliders: line("M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"),
  layers: (
    <>
      {line("M12 3 2 8l10 5 10-5-10-5Z")}
      {line("m2 13 10 5 10-5")}
    </>
  ),
  book: (
    <>
      {line("M4 4h6a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4ZM20 4h-6a3 3 0 0 0-3 3")}
      {line("M20 4v14h-7")}
    </>
  ),
  evidence: (
    <>
      <Rect x={3} y={4} width={18} height={16} rx={2} />
      {line("M3 9h18M9 9v11")}
    </>
  ),
  flask: (
    <>
      {line("M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3")}
      {line("M7 15h10")}
    </>
  ),
  quality: (
    <>
      <Circle cx={12} cy={12} r={9} />
      {line("m8 12 3 3 5-6")}
    </>
  ),
  plug: line("M9 2v6M15 2v6M6 8h12v3a6 6 0 0 1-12 0V8ZM12 17v5"),
  eye: (
    <>
      {line("M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z")}
      <Circle cx={12} cy={12} r={3} />
    </>
  ),
  shield: (
    <>
      {line("M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z")}
      {line("m9 12 2 2 4-4")}
    </>
  ),
  users: line("M12.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"),
  globe: (
    <>
      <Circle cx={12} cy={12} r={9} />
      {line("M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18")}
    </>
  ),
  puzzle: line("M10 3a2 2 0 0 1 4 0v2h4a1 1 0 0 1 1 1v4h-2a2 2 0 0 0 0 4h2v4a1 1 0 0 1-1 1h-4v-2a2 2 0 0 0-4 0v2H6a1 1 0 0 1-1-1v-4h2a2 2 0 0 0 0-4H5V6a1 1 0 0 1 1-1h4Z"),
  lifebuoy: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Circle cx={12} cy={12} r={4} />
      {line("m5.6 5.6 3.6 3.6m5.6 5.6 3.6 3.6m0-12.8-3.6 3.6m-5.6 5.6-3.6 3.6")}
    </>
  ),
  wrench: line("M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4Z"),
  search: (
    <>
      <Circle cx={11} cy={11} r={7} />
      {line("m20 20-3.5-3.5")}
    </>
  ),
  file: (
    <>
      {line("M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8l-5-5Z")}
      {line("M14 3v5h5M12 18v-6m-3 3 3-3 3 3")}
    </>
  ),
  swap: line("M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"),
  clock: (
    <>
      <Circle cx={12} cy={12} r={9} />
      {line("M12 7v5l3 2")}
    </>
  ),
  memory: (
    <>
      <Ellipse cx={12} cy={6} rx={8} ry={3} />
      {line("M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6")}
    </>
  ),
  user: (
    <>
      <Circle cx={12} cy={8} r={4} />
      {line("M4 21a8 8 0 0 1 16 0")}
    </>
  ),
  refresh: line("M20 11A8 8 0 0 0 5.3 6.3L3 9M3 4v5h5M4 13a8 8 0 0 0 14.7 4.7L21 15M21 20v-5h-5"),
  logout: line("M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3"),
  sun: (
    <>
      <Circle cx={12} cy={12} r={4} />
      {line("M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4")}
    </>
  ),
} satisfies Record<string, ReactElement>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 22, color, strokeWidth = 2 }: { name: IconName; size?: number; color: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <G fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
        {ICONS[name]}
      </G>
    </Svg>
  );
}
