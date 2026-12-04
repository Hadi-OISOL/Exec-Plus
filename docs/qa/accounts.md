> **File use case:** QA release-readiness record for accounts, email, onboarding and error wording.
> **What it does:** Lists what changed on branch `qa-accounts`, the settings, migration 0036, the endpoints for web and phone, and the decisions left to the owner.

# Accounts, email and onboarding QA (December 4)

## What changed

### 1. Email verification (new)

- New self-service password accounts get an email with a one-time link
  (`{web_origin}/verify?token=…`). The token is random (32 bytes), stored only as a
  SHA-256 hash in `account_email_verifications`, expires after 24 hours, is deleted
  when used and is replaced when a new link is sent.
- `local_accounts.email_verified_at` records the confirmation. Google accounts count
  as verified. Operator-created sessions (no local password) are never gated.
- Strictness is a setting, `EXECPLUS_EMAIL_VERIFICATION`:
  - `off`: no emails, no gating.
  - `notice` (default): email is sent; unverified people can use everything and see a
    "please confirm" banner with "Send a new link".
  - `required`: unverified password accounts can sign in, but every route except
    `/auth/*` and `/me/profile` answers `403 email_not_verified`. The web shows a
    "Confirm your email to continue" screen with resend / sign out.
  - When email is not configured (`EXECPLUS_EMAIL_MODE=disabled`) the effective mode is
    `off`. `required` without SMTP is refused at startup.
- Resend: 3 per account per hour. Link use: per-token and per-IP limits.
- A failed send never blocks sign-up; it records `email.delivery_failed` in the
  private account history. Emails are sent after the HTTP response (background task),
  so sign-up and reset timing does not reveal whether an address exists.

### 2. Self-service password reset (now end-to-end)

- Before: reset codes existed (Oct 22) but only an operator could issue one.
- Now: `POST /auth/reset-password/request {email}` always answers the same 202 message.
  If an active password account uses that email, it gets a one-time code (30 minutes)
  and a link `{web_origin}/reset?email=…&code=…`. 3 requests per email per hour.
- `POST /auth/reset-password` (unchanged contract) uses the code once, sets the new
  password and revokes every session, integration key and embed grant.
- The operator code path still works. `/auth/options.password_recovery` is
  `email_code` when email is configured, else `operator_reset_code`.

### 3. Onboarding friction (backend)

- Profile questions (`PUT /me/profile`): new `status: "in_progress"` with
  `resume_at` (a question id) saves partial answers without finishing. `GET` returns
  `resume_at`; status stays `pending` so the flow still shows. Drafts do not add
  account-history events.
- "Skip for now" never blocks: invalid answers are dropped instead of failing; a skip
  from a stale tab is applied on top of a pending profile, or returns the saved
  profile unchanged if it was already completed/skipped.
- Web flow saves a draft after each step and reopens at `resume_at`.
- File questions (data meanings) already saved partial work as `needs_review`
  drafts; a new test proves a partly answered draft reopens with its answers.

### 4. Branding (backend + emails)

- API-visible text already said Osalytix (OpenAPI title, PDF/Excel/PNG footers,
  report email subject). New account emails use Osalytix. No "ExecPlus"/"Syntelio"
  remains in user-visible API strings.
- Kept on purpose (renaming breaks clients, owner decision): the `execplus` package,
  `EXECPLUS_*` settings, `execplus_session` cookie, `X-ExecPlus-*` headers (including
  webhook `X-ExecPlus-Signature`), the webhook `User-Agent: ExecPlus-Webhook/1`, PNG
  metadata keys `ExecPlus evidence/chart`, Message-ID domain `execplus.report`,
  storage keys, database and Docker names.
- The email "From" name comes from `EXECPLUS_SMTP_SENDER`; set it to e.g.
  `Osalytix <no-reply@your-domain>`.

### 5. Error messages

- Sign-in/session: "Please sign in to continue.", "Your session has ended. Please
  sign in again.", "The email or password is incorrect, or the account is not
  active.", "Too many attempts. Please wait a few minutes and try again."
- Bad request bodies no longer mention "UUID identifiers"; missing items say "We
  couldn't find that item, or you don't have access to it."
- Plan limits say "plan limit" / "plan is not active right now" instead of "local
  allowance".
- Model/provider outages return one friendly fixed message instead of internal
  transport wording. Codes (`error.code`) are unchanged, so clients keep working.
- Two e2e specs (`operations.spec.ts`, `local-plans.spec.ts`) were updated for the
  new wording.

## New and changed endpoints (for the phone app too)

| Method | Path | Auth | Body | Reply |
| --- | --- | --- | --- | --- |
| GET | `/auth/options` | none | — | `email_verification`: `off/notice/required`; `password_recovery`: `email_code/operator_reset_code` |
| POST | `/auth/verify-email` | none | `{token}` | 200 `{message}`; 400 `verification_invalid` |
| POST | `/auth/verify-email/resend` | session | none | 202 `{message}`; 429; 503 `email_unavailable` |
| POST | `/auth/reset-password/request` | none | `{email}` | always 202 `{message}`; 429 |
| POST | `/auth/reset-password` | none | `{email, code, new_password}` | 204; 401 `reset_code_invalid` |
| GET | `/auth/account` | session | — | adds `email_verified_at`, `email_verification`; `email_verified` is now real |
| PUT | `/me/profile` | session | adds `status: "in_progress"`, `resume_at` | profile adds `resume_at` |
| any data route | session | — | 403 `email_not_verified` only in `required` mode |

Phone app: no Origin header is needed. Deep links should open `/verify?token=` and
`/reset?email=&code=` in the web app, or the app can read the same query values and
call the endpoints above. The phone app was not changed.

## Settings

- `EXECPLUS_EMAIL_VERIFICATION=off|notice|required` (default `notice`; effective
  `off` until `EXECPLUS_EMAIL_MODE=smtp`).
- Existing: `EXECPLUS_EMAIL_MODE`, `EXECPLUS_SMTP_*`, `EXECPLUS_WEB_ORIGIN` (used to
  build links).

## Migration 0036 (additive, from 0035)

- Adds `local_accounts.email_verified_at` and backfills every existing password
  account as verified (time of migration), so nobody is locked out.
- Adds `account_email_verifications` (one hashed token per account).
- Adds `user_profiles.resume_at`.
- Downgrade drops the three; unverified state and pending links are lost, and a
  later upgrade marks everyone verified again. Readiness now expects `0036`.
- Round-trip table lists in four migration tests learned the new table.

## Checks run

- Backend: new `test_email_verification.py` (7), `test_onboarding_resume.py` (3),
  `test_error_messages.py` (1), plus account, profile, migration, plan, usage, Google,
  OAuth, session and understanding test files: 659 passed, 0 failed (55 files, own
  test database). Ruff check and mypy clean; ruff format clean for changed files
  (14 untouched files were already unformatted under ruff 0.17 on `phase2`).
- Web: typecheck, lint (2 existing `<img>` warnings), 155 unit tests.
- Not completed: `next build` stopped on this machine with Next.js's own
  "known security vulnerability, upgrade Next.js" check (not caused by this change);
  a Next.js upgrade is worth scheduling separately.
- Not run: the Playwright browser suite, the full backend suite, real SMTP sending.

## Owner decisions needed

1. Launch strictness: `notice` or `required`.
2. Email provider and sender address (any SMTP over SSL/STARTTLS works today).
3. Whether Google sign-in should link to an existing password account with the same
   email (today it refuses, by design).
4. Link lifetimes (24 h verify, 30 min reset) and resend limits (3/hour) are fixed
   in code; say if they should become settings.

## Open items

- No HTML email template yet (plain text only).
- `/auth/google/*` routes are exempt from `required` gating because they sit under
  `/auth/`; data imports still need verification.
- The VPS has email disabled, so live behaviour stays as before until SMTP is set.
