> **File use case:** Records the source and license of the bundled product typefaces.
> **What it does:** Enables offline self-hosted typography without external browser font requests.

# Inter (product typeface)

Inter 4.1 variable fonts from the official rsms/inter release `Inter-4.1.zip`,
added October 19, 2026; distributed under the accompanying `Inter-LICENSE.txt` (SIL OFL 1.1).

- `InterVariable.woff2` SHA256: 693b77d4f32ee9b8bfc995589b5fad5e99adf2832738661f5402f9978429a8e3
- `InterVariable-Italic.woff2` SHA256: e564f652916db6c139570fefb9524a77c4d48f30c92928de9db19b6b5c7a262a

`next/font/local` loads them at build time as `--font-sans`; no customer data or requests go to third parties.

# Manrope (retained, unused)

Variable font from https://github.com/google/fonts/tree/main/ofl/manrope,
downloaded October 13, 2026; distributed under the accompanying OFL.txt.
Font SHA256: 3ae11c49db0455a3cc33e37d380f20fdb8c7f8b41dc07625c177e3d87a9d6ae6.
It is no longer loaded by the application and can be deleted with its license.

# Bricolage Grotesque (display) and IBM Plex Mono (code)

Bricolage Grotesque added December 4, 2026 for the "Ultramarine & Signal" direction
(`docs/design/direction-2026-12.md`); loaded by `next/font/local` in `layout.tsx` as
`--font-display-face`. Fraunces was removed with the receipt direction.

- `BricolageGrotesque-Variable.woff2` (`@fontsource-variable/bricolage-grotesque` 5.3.0,
  latin subset, axes wght 200–800, wdth 75–100, opsz 12–96)
  SHA256: a756882d8a7802ebd4663b4544a62ebedafc7227c1c159ab95eea61393af3f8e — `BricolageGrotesque-LICENSE.txt` (SIL OFL 1.1)
- `IBMPlexMono-Regular.woff2` (IBM `@ibm/plex-mono` 1.1.0), loaded by `globals.css` for query and code text
  SHA256: 49ce58b41a0e1cb921c0f58d9a5b8b96a2cc21437c7066f3ba4f24873076d131 — `IBMPlexMono-LICENSE.txt` (SIL OFL 1.1)

# December 4 (later): oisol.ai brand fonts

The owner asked the product to match https://oisol.ai/osalytix/, which uses Manrope (display),
DM Sans (body) and JetBrains Mono (labels). Latin variable subsets from Google Fonts
(fonts.gstatic.com, downloaded 2026-12-04), all SIL OFL 1.1 (`OFL.txt`). `layout.tsx` loads them
as `--font-display-face`, `--font-sans` and `--font-mono-face`. Inter, Bricolage and Plex Mono
files are no longer loaded by the layout.

- `Manrope-Variable.woff2` (wght 200–800)
- `DMSans-Variable.woff2` (opsz 9–40, wght 100–1000)
- `JetBrainsMono-Variable.woff2` (wght 100–800)
8c2def024c1bf31aacf3624ae3c4d701269b4ec3dc765c04830839f0d36b2d9e  Manrope-Variable.woff2
ca72d2bcea8f4daa783dbdfa2d9b46068c3ce38168e05918fb867aa453b4f890  DMSans-Variable.woff2
83c005d49d8a6a50474c73a5a36ac0468076e9c4a29da7bdb14995d80560a5be  JetBrainsMono-Variable.woff2
