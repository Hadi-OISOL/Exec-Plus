> **File use case:** Gap list between the Osalytix website workspace and the phone app.
> **What it does:** Maps each website workspace feature to its web file, the API endpoints it calls and its status on the phone.

# Website ↔ phone parity

Status words: **done** (was already on the phone before November 30),
**added tonight** (built on branch `mobile-parity`), **missing** (not built yet),
**not on phone** (left out on purpose; reason given).

Paths below start after `/api`. `{root}` = `/workspaces/{w}/datasets/{d}/uploads/{u}`,
`{ds}` = `/workspaces/{w}/datasets/{d}`, `{ws}` = `/workspaces/{w}`.

| Feature | Web file | API endpoints | Phone status |
|---|---|---|---|
| Sign in, sign up, Google sign-in, password reset link | `auth/auth-form.tsx`, `page.tsx` | `/auth/login`, `/auth/register`, `/auth/google/config`, `/auth/oauth/exchange`, `/auth/me`, `/auth/logout` | done |
| Get-to-know-you questions | `onboarding/onboarding-flow.tsx` | `GET/PUT /me/profile` | done |
| Upload a file, samples, storage use | `page.tsx`, `upload-manager.ts`, `upload-tray.tsx` | `{ws}/datasets`, `{ds}/uploads`, `{ws}/samples/{id}`, `/samples`, `/me/storage` | done (single request upload; resumable chunked sessions missing) |
| Choose a sheet in a multi-sheet file | `upload-tray.tsx` | `GET {root}/sheets`, `POST {root}/sheets/import` | added tonight (Prepare data screen) |
| File questions (data brief) before analytics | `data-brief-review.tsx` | `POST {root}/data-brief`, `POST {root}/understanding` | done |
| Step-by-step guided review | `guided-review.tsx` | `{root}/profile`, `{root}/understanding`, `{ds}/documents` | not on phone (the data-brief questions cover the same job in a phone-sized flow) |
| Review & refine meaning (saved versions, preferences) | `understanding-panel.tsx` | `GET {root}/understanding`, `{ds}/understandings/{id}`, `{ds}/preferences` | added tonight (Data meaning screen; editing saved measures, required filters and relationships stays on the website) |
| Column map / schema | `explore-components.tsx` | `GET {root}/schema` | added tonight (Data meaning screen) |
| Overview: KPIs and six analysts | `insights/insights-overview.tsx`, `insights/data-ready.tsx` | `GET {root}/analyst-overview[?analyst=]` | done |
| Automatic dashboard (rebuild, save as study) | `insights/auto-dashboard.tsx` | `GET {root}/auto-dashboard`, `POST {root}/auto-dashboard/rebuild`, `{ws}/auto-dashboards/{id}` | done (view); rebuild added tonight (Dashboard builder); tile edit/share controls missing |
| First findings (discovery) | `discovery-panel.tsx` | `GET {root}/discovery` | done |
| Hypothesis checks | `insights/hypotheses.tsx` | `{ws}/uploads/{u}/hypotheses` | done |
| What this data is for, follow-up focus questions | `analytics-home.tsx`, `insights/follow-up.tsx` | `{ws}/uploads/{u}/dataset-purpose`, `PUT {root}/dataset-focus` | done |
| Data quality and stored artifacts | `source-details.tsx` | `GET {root}/quality`, `GET {root}/artifacts` | done (quality); artifacts added tonight (Data meaning screen) |
| Unusual values (one-click) | `unusual-values.tsx` | `POST {root}/decision-analysis/unusual-values` | done |
| Ask Osalytix chat, tables, bars, follow-ups, choices | `ask-panel.tsx`, `answer-visualization.tsx`, `verified-narrative.tsx`, `conversation-evidence.tsx` | `POST {root}/threads`, `POST {ws}/threads/{t}/ask`, `{ws}/threads/{t}/turns/{id}/answer` (web uses jobs: `{ws}/threads/{t}/jobs`, `{ws}/jobs/{id}`) | done; added tonight: every verified statement, compound, pattern and map results, trend lines, quoted sources, evidence details, save answer. Phone still uses the synchronous /ask, so no live activity feed or cancel |
| Chat history: list, reopen, rename, hide | `chat-history.tsx` | `GET {ws}/threads`, `GET/PATCH {ws}/threads/{t}` | added tonight (All chats screen: server search, rename, hide) |
| Answer PDF export | `answer-pdf-download.tsx` | `{ws}/threads/{t}/turns/{id}/export.pdf` | done |
| Answer Excel / CSV export | `result-export-actions.tsx` | `{ws}/threads/{t}/turns/{id}/export.{pdf,xlsx,csv,png}` | added tonight (PDF, Excel, CSV bundle, chart PNG) |
| Search data catalog | `catalog-panel.tsx` | `GET {ws}/catalog?q=` | added tonight (Search data screen) |
| Dashboard builder (filters, record rows, templates) | `dashboard-panel.tsx` | `{root}/dashboard`, `{root}/dashboard-templates`, `{root}/rows`, `{root}/schema`, `{ws}/exports/dashboard` | added tonight (Dashboard builder: one equals filter, templates, record rows, save, export) |
| Insights cards and feedback (activation) | `activation-panel.tsx` | `{root}/insights`, `{ws}/onboarding`, `{ws}/feedback` | added tonight ("Worth a closer look" analytics tab with next steps and product feedback) |
| Forecasts: quick start, saved list | `forecast-panel.tsx`, `forecast-results.tsx` | `{root}/forecasts/options`, `POST {root}/forecasts`, `{ds}/forecasts[/{id}]` | done |
| Forecasts: custom setup, compare with actuals, export | `forecast-panel.tsx`, `forecast-results.tsx` | `POST {ds}/forecasts/{id}/compare`, `{ds}/forecasts/{id}/comparisons[/{c}]`, `{ds}/forecasts/{id}/export.{format}` | added tonight (Forecasts screen; dates typed as YYYY-MM-DD) |
| What-if scenarios (percent change) | `scenario-panel.tsx` | `{root}/decision-analysis/options`, `POST {root}/decision-analysis/scenarios`, `{ds}/decision-analysis[/{id}]` | done |
| Source-derived scenarios (unit economics) | `source-scenario-panel.tsx` | `POST {root}/decision-analysis/source-scenarios` | added tonight (More decision tools; correlations between simulated changes not settable) |
| Budget recommendations (allocation) | `decision-panel.tsx` | `POST {root}/decision-analysis/allocations` | done |
| Large allocations | `large-allocation-panel.tsx` | `POST {root}/decision-analysis/large-allocations` | added tonight (More decision tools) |
| Inventory reorder | `inventory-reorder-panel.tsx` | `POST {root}/decision-analysis/inventory-reorders` | added tonight (More decision tools) |
| Robust anomalies (MAD/IQR) and reviews | `decision-panel.tsx` | `POST {root}/decision-analysis/anomalies`, `{ds}/decision-analysis/{id}/reviews` | added tonight (Unusual values & anomalies screen) |
| Calendar anomalies (rolling, seasonal, drift) | `calendar-anomaly-panel.tsx` | `POST {root}/decision-analysis/rolling-anomalies`, `.../seasonal-anomalies`, `.../distribution-drift` | added tonight (drift window chart not drawn) |
| Multi-measure anomalies | `multivariate-anomaly-panel.tsx` | `POST {root}/decision-analysis/multivariate-anomalies` | added tonight (covariance matrices not shown) |
| Prediction model recipe | `prediction-model-panel.tsx` | `POST {root}/decision-analysis/prediction-models` | added tonight (More decision tools) |
| Analysis export (PDF/Excel) | decision panels | `{ds}/analyses/{id}/export.{format}?kind=` | added tonight |
| Contribution / drivers (adaptive views) | `contribution-panel.tsx` | `{root}/adaptive-views` | added tonight (Explain a change screen) |
| Studies & dashboards (boards, versions, compare, export) | `studies-panel.tsx` | `{root}/studies`, `{ds}/studies`, `{ws}/studies/{id}[/rerun]`, `{ws}/study-boards[/{id}[/export.{format}]]`, `{ws}/study-versions/{id}[/export.{format}]`, `{ws}/study-comparison` | added tonight (Studies & dashboards screen) |
| Saved work and report schedules | `saved-panel.tsx` | `{root}/saved-items`, `{ws}/saved-items/{id}/run`, `{ws}/report-schedules[/{id}]` | added tonight (Saved work screen; daily report subscribe/unsubscribe) |
| Prepare data: profile, cleaning preview/apply, restore | `profile-panel.tsx` | `{root}/profile`, `{root}/cleaning/preview`, `{root}/cleaning/apply`, `{root}/revisions`, `{root}/restore` | added tonight (Prepare data screen) |
| Documents (knowledge): upload, list, search | `knowledge-panel.tsx` | `{ds}/documents`, `POST {ds}/documents?name=&shared=`, `POST {ds}/knowledge/search` | added tonight (Documents screen; text documents up to 1 MiB) |
| Refresh & alerts (staged refresh, monitors, alerts) | `refresh-panel.tsx` | `{ds}/refresh`, `{ds}/monitors`, `{ds}/observations`, `{ws}/refresh-candidates/{id}/review|activate`, `{ws}/monitors/{id}/alerts`, `{ws}/alert-events/{id}/read` | added tonight (Refresh & alerts screen; staged file uses the single-request upload, not 500 MB resumable) |
| Connected sources list, disconnect, refresh | `sources-panel.tsx` | `{ws}/sources`, `{ws}/sources/{id}/disconnect`, `{ds}/refresh`, `{ds}/source-imports` | added tonight (Connect sources screen) |
| Database / platform connectors | `connectors-panel.tsx` | `/connectors`, `/connectors/{p}[/connect|/credentials|/preview|/sources]`, `{ws}/connectors/{p}/import` | added tonight for credential connectors; OAuth platforms must be connected once on the website (the backend connect flow is tied to a browser cookie and has no phone return address) |
| Google Sheets import | `google-sheets-import.tsx` | `/integrations/google[/status|/connect|/picker-token]`, `/integrations/google/spreadsheets/{id}`, `{ws}/google-sheets/import` | added tonight (import by pasted link once Google is connected on the website; the Google file picker cannot run on the phone) |
| Team: members, invitations | `page.tsx` | `{ws}/members`, `{ws}/invitations[/{id}]` | done; remove member and seat limit added tonight (Workspaces & access) |
| Create workspace, accept invitation, switch workspace | `page.tsx`, `workspace-select.tsx` | `POST /workspaces`, `POST {ws}/invitations/{id}/accept`, `GET /workspaces` | added tonight (Workspaces & access) |
| Account security: password, sessions, disable | `account-security.tsx` | `/auth/account`, `/auth/account/events`, `/auth/password`, `/auth/disable` | added tonight (Sign-in & security) |
| Dataset access policies | `dataset-access-panel.tsx`, `dataset-access-notice.tsx` | `{ws}/dataset-access`, `{ds}/access-policy`, `{root}/access-scope` | added tonight (Workspaces & access, owners) |
| API keys, webhooks, embeds | `integrations-panel.tsx` | `{root}/integrations/keys|webhooks|embeds` | added tonight (Connect your own tools, owners) |
| Organization / departments | `organization-panel.tsx` | `/organizations`, `{ws}/department` | added tonight (Organization & departments) |
| Company consolidation | `consolidation-panel.tsx` | `/organizations/{o}/consolidations` and options/preview | added tonight for opening and exporting saved worksheets; building a new one (three-step multi-company wizard) stays on the website |
| My memory | `agent-memory-panel.tsx` | `{ws}/agent-memory` | done |
| Audit history (search, filters) | `audit-panel.tsx` | `{ws}/audit-history?q=&action=&resource_type=&since=&until=&cursor=` | done (list); search, filters and paging added tonight |
| Plan usage | `usage-notice.tsx`, `plan-entitlements-panel.tsx` | `{ws}/plan-usage` | done |
| Usage & retention (managers) | `usage-panel.tsx`, `product-usage.tsx` | `{ws}/product-usage`, `{ws}/usage` | added tonight (Usage & retention) |
| Model usage | `model-usage-panel.tsx` | `{ws}/model-usage?days=` | added tonight (Usage & retention, owners) |
| Support requests | `support-panel.tsx` | `{ws}/support-tickets[/{id}[/messages|/reopen]]` | done |
| Onboarding progress guide | `onboarding-guide.tsx` | `{ws}/onboarding-progress` | not on phone (website first-upload tour) |
| Staff admin console, incidents, staff support queue | `admin-panel.tsx`, `incident-panel.tsx`, `support-panel.tsx` | `/admin/*` | added tonight (Admin console, staff only; incident thresholds, plan assignment and per-workspace activity report stay on the website) |
| Light / dark theme switch | `theme-control.tsx` | none | not on phone (app follows one paper-and-field look) |
