/* Use case: The oisol.ai line-icon set and the Osalytix mark for the public pages.
What it does: Renders the hidden SVG sprite copied from oisol.ai/osalytix (24px icons, stroke 2, round caps, plus the mark), an Icon helper that references a sprite symbol, and a self-contained OsalytixMark for places without the sprite. */

const MARK = `<path d="M299.4 112.8 L289.0 104.3 L278.0 96.8 L266.2 90.3 L254.0 84.9 L241.3 80.6 L228.3 77.6 L215.0 75.7 L201.7 75.0 L188.3 75.5 L175.1 77.3 L162.0 80.3 L149.3 84.4 L137.0 89.7 L125.2 96.0 L114.1 103.5 L103.7 111.8 L94.0 121.2 L85.3 131.3 L77.6 142.2 L70.8 153.7 L65.1 165.9 L60.6 178.4 L57.2 191.4 L55.0 204.6 L54.1 217.9 L54.3 231.3 L55.8 244.6 L58.4 257.7 L62.2 270.5 L67.2 283.0 L73.3 294.9 L80.5 306.2 L88.6 316.8 L97.7 326.6 L107.7 335.6 L118.4 343.6 L129.8 350.6 L141.8 356.5 L154.2 361.4 L167.1 365.0 L180.2 367.5 L193.6 368.8 L206.9 368.9 L220.3 367.7 L233.4 365.4 L246.3 361.8 L258.9 357.1 L270.9 351.3 L282.4 344.4 L293.2 336.5 L303.2 327.7 L312.4 317.9 L320.7 307.4 L327.9 296.2 L334.1 284.3 L339.3 272.0 L343.2 259.2 L346.0 246.1 L347.6 232.8 L348.0 219.4 L328.1 219.8 L329.0 231.4 L328.6 243.2 L327.0 254.9 L324.2 266.5 L320.2 277.8 L314.9 288.6 L308.6 298.8 L301.2 308.3 L292.8 316.9 L283.6 324.6 L273.6 331.2 L263.0 336.7 L252.0 341.1 L240.7 344.3 L229.1 346.2 L217.5 347.0 L206.0 346.6 L194.8 345.0 L183.8 342.3 L173.4 338.6 L163.4 334.0 L154.1 328.5 L145.5 322.3 L137.6 315.3 L130.5 307.8 L124.2 299.8 L118.7 291.4 L114.0 282.7 L110.2 273.8 L107.3 264.7 L105.1 255.6 L103.7 246.4 L103.0 237.3 L103.1 228.2 L104.0 219.3 L105.4 210.6 L107.6 202.1 L110.4 193.9 L113.7 185.9 L117.7 178.3 L122.2 171.0 L127.2 164.1 L132.7 157.6 L138.7 151.5 L145.2 145.9 L152.1 140.8 L159.5 136.2 L167.2 132.1 L175.3 128.6 L183.7 125.7 L192.5 123.5 L201.5 121.9 L210.7 121.1 L220.1 121.1 L229.6 121.8 L239.1 123.4 L248.6 125.8 L258.1 129.1 L267.3 133.3 L276.3 138.4 Z" style="fill:var(--logo-ink,#02214f)"/>
<path d="M92.0 306.0 C98.0 309.3 115.8 321.8 128.0 326.0 C140.2 330.2 152.3 332.3 165.0 331.0 C177.7 329.7 197.5 320.2 204.0 318.0" fill="none" style="stroke:var(--logo-ink,#02214f)" stroke-width="16" stroke-linecap="round"/>
<path d="M96.0 325.0 C104.2 329.5 128.0 347.2 145.0 352.0 C162.0 356.8 180.5 357.0 198.0 354.0 C215.5 351.0 234.5 344.2 250.0 334.0 C265.5 323.8 279.2 308.7 291.0 293.0 C302.8 277.3 312.7 258.5 321.0 240.0 C329.3 221.5 336.0 202.2 341.0 182.0 C346.0 161.8 349.3 129.5 351.0 119.0" fill="none" stroke="#03ad9c" stroke-width="20" stroke-linecap="round"/>
<path d="M325 109 L367 84 L375 132 Z" fill="#03ad9c" stroke="#03ad9c" stroke-width="3" stroke-linejoin="round"/>
<path d="M298.0 172.0 C296.8 180.0 295.7 205.0 291.0 220.0 C286.3 235.0 278.2 250.3 270.0 262.0 C261.8 273.7 246.7 285.3 242.0 290.0" fill="none" stroke="#03ad9c" stroke-width="17" stroke-linecap="round"/>
<path d="M118.0 281.0 C124.5 283.5 143.3 295.0 157.0 296.0 C170.7 297.0 188.5 292.7 200.0 287.0 C211.5 281.3 219.7 269.8 226.0 262.0 C232.3 254.2 236.0 243.7 238.0 240.0" fill="none" stroke="#029bfc" stroke-width="17" stroke-linecap="round"/>
<circle cx="98.5" cy="271.5" r="35.0" style="fill:var(--bg,#ffffff)"/>
<circle cx="98.5" cy="271.5" r="26.0" style="fill:var(--logo-ink,#02214f)"/>
<circle cx="240.0" cy="232.0" r="22.0" fill="#029bfc"/>
<circle cx="221.0" cy="308.0" r="27.0" style="fill:var(--bg,#ffffff)"/>
<circle cx="221.0" cy="308.0" r="19.0" fill="#029bfc"/>
<circle cx="300.0" cy="160.0" r="22.0" fill="#03ad9c"/>`;

const ICONS = `<symbol id="mark" viewBox="50 60 335 330">${MARK}</symbol>
<symbol id="i-arrow" viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="i-sun" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></g></symbol>
<symbol id="i-moon" viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" fill="currentColor"/></symbol>
<symbol id="i-spark" viewBox="0 0 24 24"><path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol>
<symbol id="i-chat" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/><path d="M9 11h.01M12 11h.01M15 11h.01"/></g></symbol>
<symbol id="i-shield" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/></g></symbol>
<symbol id="i-evidence" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/></g></symbol>
<symbol id="i-flask" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7 15h10"/></g></symbol>
<symbol id="i-quality" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></g></symbol>
<symbol id="i-toggle" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="10" rx="5"/><circle cx="16" cy="12" r="3" fill="currentColor"/></g></symbol>
<symbol id="i-eye" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></g></symbol>
<symbol id="i-users" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/></g></symbol>`;

export type IconName = "arrow" | "check" | "sun" | "moon" | "spark" | "chat" | "shield" | "evidence" | "flask" | "quality" | "toggle" | "eye" | "users";

export function Sprite() {
  return <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS }} />;
}

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return <svg className={className} width={size} height={size} aria-hidden="true" focusable="false"><use href={`#i-${name}`} /></svg>;
}

export function OsalytixMark({ size = 36, className = "mark" }: { size?: number; className?: string }) {
  return <svg className={className} width={size} height={size} viewBox="50 60 335 330" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: MARK }} />;
}
