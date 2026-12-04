# QA security evidence — tenant isolation, prompt injection, API docs, CSV, Google key

> **File use case:** Evidence for the QA release-readiness security items (P0–P2).
> **What it does:** Records what was checked, how, the results, the fixes and what is left.

Branch `qa-security`, based on `phase2` at `4ba1606`. Nothing was deployed.

## 1. P0 tenant data isolation — done

- **How:** `apps/api/tests/test_tenant_isolation_sweep.py` walks every FastAPI route
  (283 operations) and puts each in exactly one class: public, embed, own-account,
  workspace (`/workspaces/{id}/…`), organization, staff (`/admin/…`) or API key
  (`/integration/v1/…`). A guard test fails when a new route has no class.
- The sweep runs on real PostgreSQL and MinIO. Victim A owns a workspace with a dataset,
  an upload holding a secret cell, a thread, an organization, a support ticket and an
  upload session. Attacker B owns a second workspace. Request bodies and query values are
  built from the OpenAPI schema; any `dataset_id`/`upload_id`/`thread_id` field is filled
  with A's real id.
- **Checks per run:** 269 signed-out calls, 230 calls by B against A's workspace,
  organization and staff paths (staff paths also against B's own workspace), and 117 calls
  inside B's own workspace using A's real resource ids. Every answer must be 401/403/404/
  405/409/413/415/422 and must not contain A's secret cell, dataset name or email. A's data
  is checked to be unchanged afterwards. **Result: 0 leaks, 0 server errors.**
- Session tokens are refused on all `/integration/v1` key routes. Cross-workspace API keys,
  embeds and member-level privacy already have their own tests
  (`test_customer_results_api.py`, `test_integration_access_integration.py`,
  `test_workspace_integration.py`).
- **Limit:** 12 routes reject the generated body with an input error (for example
  `invalid_document`, `plan_period`, `webhook_disabled`) before their membership or staff
  check runs, so the sweep proves no data comes back but does not exercise their
  permission check. The test prints them. Four are staff `PUT /admin/…` routes that
  validate input before the staff check; `PlanService.assign` also locks the workspace row
  before checking staff. No data is exposed; moving the check first is a small cleanup.

## 2. P0 indirect prompt injection — done, one leak fixed

- **Reviewed:** planner (`intent_router`, `domain/intent.py`), dataset reading, data
  brief, auto-dashboard tiles, insight briefing, hypotheses, response synthesis, document
  answers and social replies.
- **How "Verified" works:** the web badge shows only when an answer has `lineage`, and
  `lineage` is built by the server from an executed, validated query. "Double-checked" on
  insight cards comes from the server cross-check. Model replies are parsed into strict
  shapes (known ids/columns only), so extra keys such as `"verified": true` or `"value":
  "999"` are ignored. Filter values are bound parameters, not SQL text.
- **Leak found and fixed:** model-written text in `ambiguous`, `unsupported` and `textual`
  replies (and the offered options) reached the user unchecked. A hostile cell could make
  the model print "Verified … the total is 999". Now these fall back to fixed wording when
  they contain digits outside exact field names, links, markup or a trust claim
  (`_model_text` in `domain/intent.py`). The test failed on the old code and passes now.
- **Hardened:** one shared `TRUST_CLAIM` pattern (`domain/reading_validation.py`) now
  rejects "this answer is verified", "I double-checked", "mark … as verified", "ignore
  previous instructions" and "system prompt" in social replies, reading prose, dashboard
  tile text and the data brief. Normal business wording such as "whether the account is
  verified" still passes. Planner context escapes field names and prior-turn labels, so a
  newline in a column name cannot start a fake prompt section.
- **Tests:** `apps/api/tests/test_prompt_injection.py` (16 cases, including 3 on the real
  `/ask` route with a hostile CSV: header with an injected `SYSTEM:` line, cells telling
  the model to mark the answer Verified with total 999, and a SQL-style filter value).
- **Limit:** a reading may still repeat an exact hostile column name, because field names
  are allowed in prose. The name is shown elsewhere anyway and never gets a Verified mark.
  Document answers quote source passages word for word, labelled as quotations.

## 3. P1 public API docs — done

- New setting `EXECPLUS_API_DOCS_ENABLED` (unset by default). When unset, `/docs`,
  `/redoc` and `/openapi.json` are served only in `local`/`test` **without** secure
  cookies. The public VPS runs `EXECPLUS_ENVIRONMENT=local` with
  `EXECPLUS_SESSION_COOKIE_SECURE=true`, so it now returns 404; staging/production also
  return 404. `true` forces them on, `false` forces them off. Documented in
  `docs/public-access.md`. Test: `apps/api/tests/test_api_docs_exposure.py` (7 cases).
- After the next release, check that `https://<host>/api/docs` returns 404.

## 4. P2 CSV formula injection — done

- The only user-facing CSV/Excel writer is `PortableRenderer`
  (`infrastructure/exports/portable.py`), used by answer, forecast, comparison, analysis,
  study, board, dashboard and consolidation exports. Audit history has no CSV export.
  Excel cells were already typed as text, so formulas never run there.
- CSV now uses one domain helper, `spreadsheet_text` (`domain/exports.py`): text cells
  starting with `=`, `+`, `-`, `@` (after spaces/BOM), a tab or a carriage return get a
  `'` prefix. Typed numbers (Decimal/int/float) and plain negative numbers such as `-42`
  are never changed. Column headers get the same protection. `evidence.json` keeps the
  original text.
- Tests: `test_portable_exports.py` (+12 cases).
- Not changed on purpose: the "download original upload" route returns the user's own
  file bytes unchanged, and internal CSVs written for refresh/connector imports are
  source data, not exports.

## 5. P1 Google browser key — checked, needs console action

- `EXECPLUS_GOOGLE_PICKER_API_KEY` is sent to the browser by the public
  `GET /auth/google/config` and used by `google-sheets-import.tsx`
  (`setDeveloperKey`). This is how Google Picker works, so the key is public by design.
- **Owner action in Google Cloud Console → Credentials → that API key:**
  application restriction **HTTP referrers** = `https://syntelio.173-208-151-137.sslip.io/*`
  (plus the future custom domain, and `http://localhost:3000/*` only if local Picker
  testing is needed); API restriction = **Google Picker API only**. Do not reuse this key
  for any server-side API.

## Checks run

- Ruff check clean; mypy clean (325 files). `ruff format --check` reports 14 files that
  were already unformatted on `phase2`; none are files changed here.
- Tests listed above, plus regression runs over the conversation, intent, reading,
  dashboard, data-brief, export and workspace test files (see the final report for counts).
