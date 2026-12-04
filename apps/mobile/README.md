> **File use case:** How to run the Osalytix phone app.
> **What it does:** Explains starting the Expo server, scanning it with Expo Go and which live API it uses.

# Osalytix phone app (Expo / React Native)

Talks directly to the live Osalytix API: `https://syntelio.173-208-151-137.sslip.io/api`
(set in `src/api.ts`). Accounts are the same as on the website.

## Run and scan

```bash
cd apps/mobile
npm install
npx expo start --tunnel ngrok   # works from any network
# or: npx expo start            # phone and computer on the same Wi-Fi
```

Install **Expo Go** on the phone, then scan the QR code (Android: inside Expo Go;
iPhone: with the Camera app). Expo Go must support SDK 58.

## What is in the app

Almost every website workspace feature, reached from the ☰ drawer. `PARITY.md` lists each
website feature, its API endpoints and its phone status (including what stays on the website).

- Sign in / create account / Google, get-to-know-you questions, sign-in & security
- Files: upload, samples, sheet choice, prepare and clean data, data meaning, documents, search,
  connected sources (databases; Google Sheets once connected on the website)
- Analytics tabs per file: insights, auto dashboard, findings, worth a closer look, checks,
  unusual values, forecast, data quality, about this data
- Ask Osalytix: chat with exact figures, tables, bars and trend lines, evidence, save, and
  PDF / Excel / CSV / chart downloads; all chats with search, rename and hide
- Forecasts, anomaly checks, explain a change, what-if, budget and other decision tools,
  dashboard builder, studies & boards, saved work and daily reports, refresh & alerts
- Team, workspaces & access, organizations, own-tool integrations, usage, memory,
  activity history, support, and a staff-only admin console

## Checks

```bash
npx tsc --noEmit
npm run selfcheck        # node assert checks for pure helpers (dates, uploads, chat jobs, admin, palette contrast)
npx expo export --platform ios --output-dir /tmp/mobile-export
```

The look follows the "Ultramarine & Signal" direction (`docs/design/direction-2026-12.md`):
white panels on an ultramarine field, signal yellow only for the key figure, and a thin trace
linking each verified answer to its dataset, query and rows. Colours live only in
`src/palette-values.ts` (light and dark) and are read through `color` from `src/theme.ts`; kit
styles live in `src/ui.tsx`. Headings use Bricolage Grotesque (SIL OFL, `assets/fonts/`, loaded
with `expo-font`); if the font cannot load the app falls back to the system bold face.
