> **File use case:** Release-readiness QA record for verified answers, exports, intake and forecast/decision honesty.
> **What it does:** Lists the cases covered, results, bugs fixed, launch switches added and open items needing a decision.

# Correctness, export fidelity and intake hardening QA

Branch `qa-correctness`, started from `phase2` at 4ba1606. Everything here runs in the
normal `pytest` run with no model: deterministic plans only, no LLM supplies a number.

## 1. Verified-answer correctness on edge data (P0)

`apps/api/tests/test_qa_verified_correctness.py`: **27 tests**, each uploading a tiny fictional
file over HTTP, then running the real `AnalyticsService.run_query` / `query_records` path
(governed plan → validated SQL → DuckDB → receipt). Every answer is compared with an
independent `decimal`/stdlib reference (no floats), then **replayed** both through the service
and the HTTP replay route, and the wire text is checked.

Cases covered:

- Nulls and placeholders (`n/a`, `NULL`, `#N/A`, dashes…) for SUM/AVG/COUNT/COUNT(*)/MIN/MAX and `is_missing`.
- Null groups and `share_of_total` percentages.
- Text-typed numbers: padded and scientific values sum exactly. Grouped (`1,234.50`),
  currency (`$12`), accounting (`(45)`) and decimal-comma (`1,5`) values are **refused** as
  measures, never guessed. A mixed column is refused, naming the column and row.
- Precision: int64-max sums give an exact big integer as a wire string; 1e-27 values stay
  exact. AVG rounds half-even at 12 places.
- Dates: day/week/month/quarter/year/weekday/weekend buckets, including leap day and a blank
  date. Time-zoned values are bucketed in UTC. Spelled dates ("Thu, 02 Apr 2026") are
  accepted; ambiguous slash dates are refused at their row.
- Duplicates are counted, not collapsed.
- Top-N with ties, ascending order with nulls last, extremum and ordered record lists.
- Text filters: exact, padded and case-insensitive matches, plus `is_missing`.
- Empty results: SUM gives null, COUNT gives 0, grouped gives no rows, and a sentence answer
  says "No matching numeric values".
- Joins: matched-key grouping works; the fan-out refusal ("unique left keys") and the
  non-unique right-key refusal both work.
- Ratio and percent via the derived-measure path, against a reference.

Bugs found and fixed:

| Bug | Fix |
| --- | --- |
| Weekday/weekend split put rows with a **missing date** into "weekday". | `domain/semantics.py` now emits `CASE WHEN ISODOW>=6 THEN 'weekend' WHEN ISODOW<6 THEN 'weekday' END`, so missing stays missing. The validator accepts both the new and the old form, so old receipts still replay exactly. |
| Top-N **silently dropped groups tied** with the last kept value. | `tied_limit()` widens the cut to keep every tied group (capped at 1000). The analytics service runs a short unrecorded probe to find ties; the recorded SQL keeps a plain `LIMIT`, so replay is exact. |
| A text filter with stray spaces (`" North "`) **matched nothing**, because cells are trimmed and the value was not. | `normalize_filter_value` now trims text values. Access policies still match separately, so permissions are unchanged. |

## 2. Export and replay fidelity (P2)

`apps/api/tests/test_qa_export_fidelity.py`: **30 tests**. They cover saved answers and
dashboards, studies and boards, forecasts (history, estimates, lower/upper), and scenario,
anomaly and allocation analyses. Each is checked in **xlsx, csv-evidence zip, png
(embedded evidence) and pdf**, with every exported cell compared to the API value.
The edge file has negatives, zero, a duplicate, a null value, a null group, 1e-27 and
99,999,999,999. All receipts are replayed. A leading `'` is tolerated only on text cells
starting with `= + - @`; cell escaping was not changed. One more test checks that the same
forecast, anomaly and allocation request gives an identical result twice.

Bug found and fixed:

- Exports wrote Decimals with `str()`, so values showed as `0E-12`, `-0E-27`, `1E-27` or
  `1E+3`, while the API shows `0`, `0`, `0.000…001` and `1000`. `domain/exports.exact_text`,
  the PDF `_cell` and the thread export now use the same `decimal_text` as the API wire format.

## 3. Intake hardening and launch switches (P2)

`apps/api/tests/test_qa_ingestion_hardening.py`: **35 tests**.

- **CSV**:
  - UTF-8 BOM, CRLF and quoted newlines are kept exactly.
  - These are refused with a clear code, never truncated:
    - UTF-16 and cp1252 text;
    - short and long rows;
    - blank, empty or duplicate headers (also case/space duplicates);
    - header-only files and blank rows;
    - files with more than 1,000 columns or more than 99,999 data rows.
- **Excel**:
  - Dates, date-times, 0.1, serial-looking numbers, booleans and error cells become exact text.
  - Empty sheets are refused.
  - An error cell in a measure is refused at query time, naming its row.
- **Database values**:
  - TIME, INTERVAL, UUID, tiny and negative Decimals, big integers, dates and zoned date-times
    map to plain exact text.
  - Binary values are refused.

Bugs found and fixed:

- Database TIME/INTERVAL values were imported wrapped in literal quotes (`"12:30:00"`).
  `domain/connectors.scalar` now uses `isoformat()` for `time` and plain `str()` for others.
- A UTF-16 CSV gave a confusing "null bytes" error. It now says the file is UTF-16 and asks
  for CSV UTF-8 (`unsupported_encoding`).

Launch switches (all **default on**; nothing was turned off):

| Setting | Off means |
| --- | --- |
| `EXECPLUS_EXOTIC_READERS_ENABLED` | New SPSS (.sav/.zsav), Stata (.dta), SAS (.sas7bdat/.xpt), XML and SQLite uploads are refused with 415 `format_disabled`. This is checked on direct upload, on upload-session start and inside archives during columnar conversion. CSV, Excel, ODS, JSON and Parquet stay available. |
| `EXECPLUS_FORECASTING_ENABLED` | Forecast routes, forecast exports and the integration forecast read return 404 `feature_disabled`. |
| `EXECPLUS_DECISION_ANALYSIS_ENABLED` | Decision-analysis routes and analysis exports return 404 `feature_disabled`. |

The tests cover both the on and off states for all three switches.

## 4. Forecast and decision honesty review (P2)

Reviewed: `domain/forecasting.py`, `advanced_forecasting`, `analysis_report_documents`,
`forecast-results.tsx`, `cp_sat_worker`, large allocation, scenario simulation,
prediction models and insights/trends. No wording fix was needed.

- Error measures (MAE vs a naive benchmark, validation before an untouched test window) are
  shown with every forecast.
- Ranges are labelled by version:
  - v1: heuristic ("no guaranteed coverage").
  - v2/v4/v5: empirical.
  - v3: the only calibrated range, an 80% split-conformal range with its caveat.
  - The PDF says "not calibrated confidence intervals" where that applies.
- Randomness is seeded:
  - Scenario simulation, distance calibration, columnar samples and prediction-model holdout
    (`stratified-floyd-splitmix64-v1`) all use fixed seeds.
  - CP-SAT allocation runs with one worker, `random_seed=0` and a fixed deterministic time.
  - The new repeat test above confirms identical results.
- Decision outputs state their assumptions and limits:
  - fixed costs and additive benefits;
  - no causal effect claimed;
  - feasible vs optimal shown;
  - anomaly scores are not probabilities.
  - Trend notes say they "do not predict".

## Open items (need a product or CEO decision)

1. **INNER joins silently drop rows whose key has no match.** The answer is correct for the
   matched rows but does not say how many were left out. Suggest showing the unmatched count.
2. `1,234.50`, `$12`, `(45)` and decimal-comma `1,5` are refused as measures rather than
   parsed. That is safe but strict. Parsing them is a product decision, and it would need a new
   profile version.
3. The formula guard also refuses plain cells like `-`, `+92…` and `-1,234`. This belongs to
   the CSV-injection owner; it is noted here only.
4. AVG is rounded to 12 places, so an average of 1e-27 values shows `0`.
5. A database `NaN` arrives as text `nan` and is treated as missing.
6. The CSV limit is 99,999 data rows on the legacy path (the header counts as a row).
7. The top-N tie probe is an internal read that is not in the audit receipt; the recorded query
   alone reproduces the answer.
8. The web app still shows the forecast and decision menus when a switch is off. The user
   then gets a clear 404 message. A capabilities endpoint would let the UI hide them.
9. Old weekend receipts keep the old "missing date counted as weekday" result on replay, by
   design.
10. The baseline already has 14 files that fail `ruff format --check`:
    - 4 source files: `dashboard_templates.py`, `data_diagram.py`, `group_relationships.py`,
      `routes/activation.py`;
    - 10 test files.

    None of them were touched here.

## Checks run

- QA suites: 27 + 30 + 35, all pass.
- Affected existing suites pass:
  - semantics, executor, joins, dates, record counts, placeholders, query precision,
    analytics integration;
  - all export, PDF and report suites;
  - architecture, bootstrap, settings, file parser, format readers, columnar;
  - all connector suites, upload sessions, refresh upload sessions.
- `ruff check apps/api tests` passes; `ruff format --check` passes on every changed file;
  `mypy apps/api/src` passes (325 files).
- **Not run:** the single full backend suite, web/browser suites and any VPS or live check.
