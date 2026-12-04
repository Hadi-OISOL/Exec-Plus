/* Use case: Full forecasting on the phone, matching the website's Forecasts view.
What it does: Creates basic or advanced forecasts with declared coverage, reopens saved forecasts, compares them with later actuals and downloads them, showing the server's exact estimates, errors and limitations. */

import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { api, downloadAndShare, MIME, rootOf, Source } from "../api";
import { useNav } from "../nav";
import { DatePicker } from "../DatePicker";
import { color, space } from "../theme";
import {
  Button,
  Card,
  Choice,
  Disclosure,
  Empty,
  ErrorText,
  Field,
  H,
  Line,
  ListItem,
  Lines,
  Loading,
  Notice,
  P,
  Pick,
  Receipt,
  Screen,
  Table,
  Toggle,
  Trend,
  exact,
  s,
  when,
  why,
} from "../ui";

type Metrics = {
  count: number;
  mae: string | null;
  rmse: string | null;
  wape_percent: string | null;
  mape_percent: string | null;
  mape_count: number;
  zero_actual_count: number;
};
type Point = { period: string; estimate: string; actual?: string | null; lower: string; upper: string; error?: string | null; status?: string };
type Window = { start: string; end: string; count: number };
type Summary = { method: string; validation_mae: string; test_mae: string } | null | undefined;
type Regressors = {
  selected: string;
  effects?: Record<string, string> | null;
  effects_label: string;
  event_declared: boolean;
  future_event_periods: string[];
  best_without_regressors: Summary;
  best_with_regressors?: Summary;
  best_calendar_only?: Summary;
  best_with_declared?: Summary;
};
type Result = {
  version: string;
  frequency: "daily" | "monthly";
  method: { id: string };
  windows: Record<string, Window>;
  history: { period: string; actual: string }[];
  accuracy: Metrics;
  predictions: Point[];
  selection: { criterion: string; candidates: { method: string; parameters: object; metrics: Metrics }[]; excluded?: { method: string; reason: string }[] };
  uncertainty: { label: string; coverage_guaranteed: boolean; backtest_coverage?: { inside: number; count: number; label: string } };
  regressors?: Regressors;
  benchmark?: { accuracy: Metrics; beats_baseline_mae: boolean };
  limitations: string[];
  commentary?: string[];
};
type Run = {
  id: string;
  name: string;
  created_at: string;
  request: { metric: string; aggregation: string; frequency: string; horizon: number };
  evidence: { unit: string; limitations: string[] };
  result: Result;
};
type RunSummary = { id: string; name: string; created_at: string; request: { metric: string; frequency: string; horizon: number } };
type Comparison = {
  id: string;
  created_at: string;
  result: { rows: Point[]; metrics: Metrics; observed_count: number; pending_count: number; commentary?: string[]; limitations?: string[] };
};
type ComparisonSummary = { id: string; created_at: string };
type Quick =
  | { kind: "forecast"; message: string; name: string; time_column: string; metric: string; aggregation: string; frequency: "daily" | "monthly"; horizon: number; coverage_start: string; coverage_end: string }
  | { kind: "no_timeline"; title: string; message: string; alternatives: { tool: string; label: string; description: string; available: boolean }[] }
  | { kind: string; message: string };
type Options = {
  state: "ready" | "needs_review" | "unsupported";
  meaning_state?: string;
  revision_id: string;
  understanding_id: string | null;
  date_columns: string[];
  metrics: { name: string; unit: string; aggregations: string[] }[];
  advanced_methods?: { id: string; label: string; requires_season: boolean }[];
  event_columns?: string[];
  predictor_columns?: string[];
  holiday_calendars?: { id: string; label: string; first_year: number; last_year: number }[];
  blockers?: { code: string; message: string }[];
  limitations: string[];
  defaults: { coverage_start: string | null; coverage_end: string | null };
  quick_start?: Quick;
};
type Engine = "basic-v1" | "advanced-v2" | "advanced-v3" | "advanced-v4" | "advanced-v5";
type Predictor = { column: string; aggregation: "sum" | "avg"; future: string };

const ENGINES: [Engine, string][] = [
  ["basic-v1", "Basic — compare simple methods"],
  ["advanced-v2", "Advanced — smoothing and trends"],
  ["advanced-v3", "Advanced with calibrated 80% ranges"],
  ["advanced-v4", "Advanced with calendar effects"],
  ["advanced-v5", "Advanced with holidays and outside predictors"],
];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const list = (text: string) => text.split(/[\s,]+/).filter(Boolean);
const words = (text: string) => text.replace(/_/g, " ");

export function ExportActions({ path, label, chart = false }: { path: string; label: string; chart?: boolean }) {
  const [format, setFormat] = useState<"pdf" | "xlsx" | "csv" | "png">("pdf");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const formats: ["pdf" | "xlsx" | "csv" | "png", string][] = [
    ["pdf", "PDF"],
    ["xlsx", "Excel"],
    ["csv", "CSV"],
    ...(chart ? ([["png", "Chart"]] as ["png", string][]) : []),
  ];
  async function start() {
    setBusy(true);
    setNote("");
    setError("");
    try {
      const [base, query] = path.split("?");
      const params = new URLSearchParams(query);
      params.set("chart", "0");
      const extension = format === "csv" ? "zip" : format;
      await downloadAndShare(`${base}.${format}?${params}`, `osalytix-${label}.${extension}`, format === "csv" ? MIME.zip : MIME[format]);
      setNote("Ready to share. Your saved result stays unchanged.");
    } catch (cause) {
      setError(why(cause, "Download failed. Try again."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Disclosure title={`Download ${label}`}>
      <Choice label="File type" options={formats} value={format} onChange={setFormat} />
      <P muted>
        {format === "xlsx"
          ? "Every value is stored as text so long numbers stay exact."
          : format === "csv"
            ? "A .zip with every row and its evidence."
            : format === "png"
              ? "A picture of the saved chart."
              : "A report with figures, exact tables and source evidence."}{" "}
        A shared copy cannot be recalled.
      </P>
      <Button kind="secondary" label="Download and share" onPress={start} busy={busy} />
      <Notice text={note} tone="success" />
      <ErrorText text={error} />
    </Disclosure>
  );
}

function Accuracy({ title, value, unit }: { title: string; value: Metrics; unit: string }) {
  return (
    <View style={{ gap: space(1) }}>
      <Text style={s.label}>{title}</Text>
      <P muted>{value.count} evaluated periods. Lower error is better; it does not promise future accuracy.</P>
      <Line label={`Mean absolute error (${unit})`} value={value.mae ?? "Not available"} />
      <Line label={`Root mean squared error (${unit})`} value={value.rmse ?? "Not available"} />
      <Line label="Weighted absolute % error" value={value.wape_percent === null ? "Not available" : `${value.wape_percent}%`} />
      <Line label="Mean absolute % error" value={value.mape_percent === null ? "Not available" : `${value.mape_percent}%`} />
    </View>
  );
}

function ForecastResult({ run, comparison, exportPath }: { run: Run; comparison?: Comparison; exportPath: string }) {
  const result = run.result;
  const unit = run.evidence.unit;
  const observed = new Map((comparison?.result.rows ?? []).map((p) => [p.period, p]));
  const rows = result.predictions.map((p) => {
    const match = observed.get(p.period);
    return [p.period, p.estimate, p.lower, p.upper, match?.actual ?? null, match?.error ?? null, match?.status === "observed" ? "Observed" : "Pending"];
  });
  const commentary = [...(result.commentary ?? []), ...(comparison?.result.commentary ?? [])];
  const limits = [...new Set([...result.limitations, ...run.evidence.limitations, ...(comparison?.result.limitations ?? [])])];
  const calendar = result.regressors;
  return (
    <Receipt title={run.name} kicker="Saved forecast · private" stamp="Estimate" stampTone="saffron" footer={`Created ${when(run.created_at)}`}>
      <Line label="Measure" value={`${run.request.aggregation.charAt(0).toUpperCase()}${run.request.aggregation.slice(1)} of ${run.request.metric}`} />
      <Line label="Unit" value={unit} />
      <Line label="Period" value={result.frequency} />
      <Line label="Method" value={words(result.method.id)} />
      <P muted>
        {result.uncertainty.label}
        {result.uncertainty.coverage_guaranteed ? "" : " This range has no guaranteed coverage probability."}
      </P>
      {result.benchmark && !result.benchmark.beats_baseline_mae ? (
        <Notice text="This forecast did not beat a simple last-value estimate on held-out data. Check the errors before relying on it." />
      ) : null}
      {result.history.length > 1 ? (
        <>
          <Text style={[s.label, { marginTop: space(3) }]}>Observed history ({unit})</Text>
          <Trend rows={result.history.slice(-48).map((p) => ({ label: p.period, value: p.actual }))} />
        </>
      ) : null}
      {result.predictions.length > 1 ? (
        <>
          <Text style={[s.label, { marginTop: space(3) }]}>Forecast estimates ({unit})</Text>
          <Trend rows={result.predictions.map((p) => ({ label: p.period, value: p.estimate }))} />
        </>
      ) : null}
      <P muted>Chart shapes are approximate; the table keeps every exact value.</P>
      <P muted>
        {comparison
          ? `${comparison.result.observed_count} observed periods · ${comparison.result.pending_count} awaiting complete actual data.`
          : "Compare a later, complete file below to add observed values."}
      </P>
      <Table columns={["Period", "Forecast", "Lower", "Upper", "Actual", "Error", "State"]} rows={rows} />
      {commentary.length ? (
        <>
          <Text style={[s.label, { marginTop: space(3) }]}>What the results say</Text>
          {commentary.map((line, i) => (
            <P key={i}>{line}</P>
          ))}
        </>
      ) : null}
      <View style={{ marginTop: space(3) }}>
        <Disclosure title="How accurate was this forecast?">
          {comparison ? <Accuracy title="Against later actual data" value={comparison.result.metrics} unit={unit} /> : null}
          <Accuracy title="Held-out backtest" value={result.accuracy} unit={unit} />
          {result.benchmark ? (
            <P muted>
              Last-value baseline MAE: {exact(result.benchmark.accuracy.mae ?? "Not available")} {unit}.{" "}
              {result.benchmark.beats_baseline_mae ? "The selected method beat this baseline." : "The selected method did not beat this baseline."}
            </P>
          ) : null}
          {result.uncertainty.backtest_coverage ? (
            <P muted>
              {result.uncertainty.backtest_coverage.inside} of {result.uncertainty.backtest_coverage.count} held-out actual values fell within the range.{" "}
              {result.uncertainty.backtest_coverage.label}
            </P>
          ) : null}
        </Disclosure>
        {calendar ? (
          <Disclosure title="Calendar effects comparison">
            <P muted>
              {calendar.selected === "calendar_regression"
                ? "Calendar effects won on the earlier windows, so this forecast uses them."
                : calendar.selected === "declared_regressors"
                  ? "Holidays and outside predictors won on the earlier windows."
                  : "Calendar effects did not beat the best smoothing method, so they are not used."}
            </P>
            <Table
              columns={["Approach", "Method", `Earlier error (${unit})`, `Later test error (${unit})`]}
              rows={(
                [
                  ["Without calendar effects", calendar.best_without_regressors],
                  ["With calendar effects", calendar.best_with_regressors ?? calendar.best_calendar_only ?? null],
                  ...(calendar.best_with_declared ? [["With holidays and predictors", calendar.best_with_declared] as const] : []),
                ] as const
              ).map(([label, item]) => [label, item ? words(item.method) : "Not eligible", item?.validation_mae ?? "—", item?.test_mae ?? "—"])}
            />
            {calendar.effects ? (
              <>
                <P muted>{calendar.effects_label}</P>
                <Table columns={["Effect", `Average difference (${unit})`]} rows={Object.entries(calendar.effects)} />
              </>
            ) : null}
            {calendar.event_declared ? <P muted>Declared future event periods: {calendar.future_event_periods.join(", ") || "none"}.</P> : null}
          </Disclosure>
        ) : null}
        <Disclosure title="What this forecast assumes">
          <Lines items={limits} />
        </Disclosure>
        <Disclosure title="Method and time windows">
          {Object.entries(result.windows).map(([name, w]) => (
            <Line key={name} label={words(name)} value={`${w.start} to ${w.end} · ${w.count}`} />
          ))}
          <P muted>Selection: {words(result.selection.criterion)}. Candidates were compared on validation data; test errors are separate.</P>
          <Table
            columns={["Candidate", "Validation MAE", "Validation RMSE"]}
            rows={result.selection.candidates.map((c) => [words(c.method), c.metrics.mae, c.metrics.rmse])}
          />
          {(result.selection.excluded ?? []).map((item, i) => (
            <P key={i} muted>
              {item.method}: {item.reason}
            </P>
          ))}
        </Disclosure>
        <ExportActions path={`${exportPath}/export`} label="forecast" chart />
        {comparison ? <ExportActions path={`${exportPath}/comparisons/${comparison.id}/export`} label="actual comparison" chart /> : null}
      </View>
    </Receipt>
  );
}

export function ForecastsScreen({ source }: { source: Source }) {
  const nav = useNav();
  const root = rootOf(source);
  const datasetRoot = `/workspaces/${source.workspaceId}/datasets/${source.datasetId}`;
  const [options, setOptions] = useState<Options | null>(null);
  const [history, setHistory] = useState<RunSummary[]>([]);
  const [selected, setSelected] = useState<Run | null>(null);
  const [comparisons, setComparisons] = useState<ComparisonSummary[]>([]);
  const [comparison, setComparison] = useState<Comparison | undefined>();
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);

  const [name, setName] = useState("");
  const [time, setTime] = useState("");
  const [metric, setMetric] = useState("");
  const [aggregation, setAggregation] = useState("");
  const [frequency, setFrequency] = useState<"daily" | "monthly">("monthly");
  const [horizon, setHorizon] = useState("3");
  const [seasonal, setSeasonal] = useState(false);
  const [engine, setEngine] = useState<Engine>("basic-v1");
  const [family, setFamily] = useState("auto");
  const [eventColumn, setEventColumn] = useState("");
  const [futureEvents, setFutureEvents] = useState("");
  const [holidays, setHolidays] = useState(false);
  const [holidayDates, setHolidayDates] = useState("");
  const [predictors, setPredictors] = useState<Predictor[]>([0, 1, 2].map(() => ({ column: "", aggregation: "avg", future: "" })));
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [actualStart, setActualStart] = useState("");
  const [actualEnd, setActualEnd] = useState("");
  const [actualConfirmed, setActualConfirmed] = useState(false);

  useEffect(() => {
    let live = true;
    setOptions(null);
    setError("");
    Promise.all([api<Options>(`${root}/forecasts/options`), api<RunSummary[]>(`${datasetRoot}/forecasts`)])
      .then(([next, runs]) => {
        if (!live) return;
        setOptions(next);
        setHistory(runs);
        setStart(next.defaults.coverage_start ?? "");
        setEnd(next.defaults.coverage_end ?? "");
        setActualStart(next.defaults.coverage_start ?? "");
        setActualEnd(next.defaults.coverage_end ?? "");
      })
      .catch((cause) => live && setError(why(cause, "Forecast options could not be loaded.")));
    return () => {
      live = false;
    };
  }, [root, tick]);

  async function work(label: string, action: () => Promise<void>) {
    if (pending) return;
    setPending(label);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(why(cause, "This forecast request could not complete."));
    } finally {
      setPending("");
    }
  }

  const metricName = metric || options?.metrics[0]?.name || "";
  const chosenMetric = options?.metrics.find((m) => m.name === metricName);
  const chosenAggregation = chosenMetric?.aggregations.includes(aggregation) ? aggregation : chosenMetric?.aggregations[0] ?? "";
  const timeColumn = time || options?.date_columns[0] || "";
  const ready = options?.state === "ready";
  const quick = options?.quick_start;
  const maxHorizon = frequency === "daily" ? 30 : 12;
  const advanced = engine !== "basic-v1";
  const calendarEngine = engine === "advanced-v4" || engine === "advanced-v5";

  function submit(body: Record<string, unknown>) {
    if (!options) return;
    return work("Checking the time series and comparing forecast methods…", async () => {
      const result = await api<Run>(`${root}/forecasts`, {
        body: { ...body, filters: [], coverage_confirmed: true, revision_id: options.revision_id, understanding_id: options.understanding_id },
      });
      setSelected(result);
      setComparison(undefined);
      setComparisons([]);
      setHistory((items) => [result, ...items.filter((i) => i.id !== result.id)]);
    });
  }

  function create() {
    const steps = Number(horizon);
    if (!/^\d+$/.test(horizon) || steps < 1 || steps > maxHorizon) return setError(`Periods to forecast must be a whole number from 1 to ${maxHorizon}.`);
    if (!DATE.test(start) || !DATE.test(end)) return setError("Choose both coverage dates.");
    const chosen = predictors.filter((p) => p.column);
    submit({
      name: name.trim() || `${metricName} forecast`.slice(0, 100),
      time_column: timeColumn,
      metric: metricName,
      aggregation: chosenAggregation,
      frequency,
      horizon: steps,
      season_length: seasonal ? (frequency === "daily" ? 7 : 12) : null,
      ...(advanced ? { engine, method_family: family } : {}),
      ...(calendarEngine && eventColumn ? { event_column: eventColumn, future_event_periods: list(futureEvents) } : {}),
      ...(engine === "advanced-v5"
        ? {
            ...(holidays && options?.holiday_calendars?.[0] ? { holiday_calendar: options.holiday_calendars[0].id } : {}),
            ...(list(holidayDates).length ? { holiday_dates: list(holidayDates) } : {}),
            ...(chosen.length ? { predictors: chosen.map((p) => ({ column: p.column, aggregation: p.aggregation, future_values: list(p.future) })) } : {}),
          }
        : {}),
      coverage_start: start,
      coverage_end: end,
    });
  }

  function quickForecast() {
    if (!ready || quick?.kind !== "forecast") return;
    const q = quick as Extract<Quick, { kind: "forecast" }>;
    submit({
      name: q.name,
      time_column: q.time_column,
      metric: q.metric,
      aggregation: q.aggregation,
      frequency: q.frequency,
      horizon: q.horizon,
      season_length: null,
      coverage_start: q.coverage_start,
      coverage_end: q.coverage_end,
    });
  }

  function open(id: string) {
    work("Checking the saved forecast and its original evidence…", async () => {
      const value = await api<Run>(`${datasetRoot}/forecasts/${id}`);
      setSelected(value);
      setComparison(undefined);
      setComparisons(await api<ComparisonSummary[]>(`${datasetRoot}/forecasts/${id}/comparisons`));
    });
  }

  function compare() {
    if (!selected || !options) return;
    if (!DATE.test(actualStart) || !DATE.test(actualEnd)) return setError("Choose both actual coverage dates.");
    work("Checking this file against the saved forecast…", async () => {
      const value = await api<Comparison>(`${datasetRoot}/forecasts/${selected.id}/compare`, {
        body: {
          upload_id: source.upload.id,
          revision_id: options.revision_id,
          understanding_id: options.understanding_id,
          coverage_start: actualStart,
          coverage_end: actualEnd,
          coverage_confirmed: true,
        },
      });
      setComparison(value);
      setComparisons((items) => [value, ...items]);
      setActualConfirmed(false);
    });
  }

  const blocked = !confirmed || !metricName || !timeColumn || (advanced && family === "holt_winters_additive" && !seasonal);
  const columns = options?.predictor_columns ?? [];

  return (
    <Screen kicker="Look ahead, with context" title="Forecasts" onBack={nav.back}>
      <ErrorText text={error} />
      {!options ? (
        error ? <Button kind="secondary" label="Try again" onPress={() => setTick((n) => n + 1)} /> : <Loading label="Checking whether this file can be forecast…" />
      ) : (
        <>
          <P muted>Estimate future values from the dates in {source.datasetName}. Each run keeps its method, past accuracy and uncertainty visible.</P>
          {options.meaning_state === "confirmed" ? <Notice text="Your saved data meanings are in use." tone="success" /> : null}
          {quick?.kind === "no_timeline" ? (
            <Card>
              <Text style={s.label}>{(quick as Extract<Quick, { kind: "no_timeline" }>).title}</Text>
              <P>{quick.message}</P>
              {(quick as Extract<Quick, { kind: "no_timeline" }>).alternatives
                .filter((a) => a.available)
                .map((a) => (
                  <P key={a.tool} muted>
                    • {a.label}: {a.description}
                  </P>
                ))}
            </Card>
          ) : !ready ? (
            <Card>
              <Text style={s.label}>{options.state === "needs_review" ? "Review meanings before forecasting" : "A forecast needs a measure with a confirmed unit"}</Text>
              {options.state === "needs_review" && quick ? (
                <P>{quick.message}</P>
              ) : (
                (options.blockers ?? [{ code: "legacy", message: "Confirm a date column and a measure with a fixed unit before forecasting." }]).map((b) => (
                  <P key={b.code}>{b.message}</P>
                ))
              )}
              <P muted>Open the file's questions from Analytics to review meanings and units.</P>
            </Card>
          ) : quick?.kind === "forecast" ? (
            <Card tone="field">
              <Text style={{ color: color.onFieldMuted, fontWeight: "600", fontSize: 14 }}>Ready to forecast</Text>
              <Text style={{ color: color.onField, fontSize: 15, lineHeight: 22, marginVertical: space(2) }}>{quick.message}</Text>
              <Button label={`Forecast ${(quick as Extract<Quick, { kind: "forecast" }>).metric}`} onPress={quickForecast} busy={!!pending} />
            </Card>
          ) : quick ? (
            <Notice text={quick.message} />
          ) : null}

          {ready ? (
            <Disclosure title="Set up your own forecast" initiallyOpen={quick?.kind !== "forecast"}>
              <Lines items={options.limitations} />
              <Pick label="Date column" options={options.date_columns} value={timeColumn} onChange={(v) => { setTime(v); setConfirmed(false); }} />
              <Pick label="Measure" options={options.metrics.map((m) => m.name)} value={metricName} onChange={(v) => { setMetric(v); setAggregation(""); }} />
              {chosenMetric ? <P muted>Unit: {chosenMetric.unit}</P> : null}
              <Pick label="Combine each period by" options={chosenMetric?.aggregations ?? []} value={chosenAggregation} onChange={setAggregation} />
              <Choice
                label="Period"
                options={[["monthly", "Monthly"], ["daily", "Daily"]] as const}
                value={frequency}
                onChange={(v) => {
                  setFrequency(v);
                  setConfirmed(false);
                }}
              />
              <Field label={`Periods to forecast (1–${maxHorizon})`} value={horizon} onChangeText={setHorizon} keyboardType="number-pad" maxLength={2} />
              <Text style={s.label}>Forecast approach</Text>
              <View style={{ gap: space(2) }}>
                {ENGINES.map(([key, label]) => (
                  <Toggle
                    key={key}
                    label={label}
                    value={engine === key}
                    onChange={() => (key === "basic-v1" || options.advanced_methods?.length ? setEngine(key) : setError("Advanced methods are not available for this file."))}
                  />
                ))}
              </View>
              {advanced ? (
                <>
                  <Pick
                    label="Advanced method family"
                    options={(options.advanced_methods ?? []).map((m) => m.label)}
                    value={options.advanced_methods?.find((m) => m.id === family)?.label ?? ""}
                    onChange={(label) => setFamily(options.advanced_methods?.find((m) => m.label === label)?.id ?? "auto")}
                  />
                  <P muted>Methods are compared on three earlier windows, then tested on a later window. Simple baselines stay in the comparison. Ranges show earlier errors, not a probability of being right.</P>
                  {family === "holt_winters_additive" && !seasonal ? <Notice text="Turn on the seasonal comparison below before continuing." /> : null}
                </>
              ) : null}
              {calendarEngine ? (
                <>
                  <Pick label="Known event column (0 or 1 per row) · optional" options={["None", ...(options.event_columns ?? []).filter((c) => c !== metricName)]} value={eventColumn || "None"} onChange={(v) => setEventColumn(v === "None" ? "" : v)} />
                  {eventColumn ? (
                    <>
                      <Field label="Future event dates in the horizon" value={futureEvents} onChangeText={setFutureEvents} placeholder="2024-03-13, 2024-03-20" autoCapitalize="none" />
                      <DatePicker label="Add an event date" value="" onChange={(v) => v && setFutureEvents((all) => (all.trim() ? `${all.trim()}, ${v}` : v))} />
                    </>
                  ) : null}
                </>
              ) : null}
              {engine === "advanced-v5" ? (
                <>
                  {options.holiday_calendars?.[0] ? (
                    <Toggle
                      label={`Use the built-in ${options.holiday_calendars[0].label} (${options.holiday_calendars[0].first_year}–${options.holiday_calendars[0].last_year}). Moon-sighting holidays are not included.`}
                      value={holidays}
                      onChange={setHolidays}
                    />
                  ) : null}
                  <Field label="Holiday or closure dates" value={holidayDates} onChangeText={setHolidayDates} placeholder="2024-04-10, 2024-04-11" autoCapitalize="none" />
                  <DatePicker label="Add a holiday or closure date" value="" onChange={(v) => v && setHolidayDates((all) => (all.trim() ? `${all.trim()}, ${v}` : v))} />
                  {predictors.map((p, i) => (
                    <View key={i} style={{ gap: space(2) }}>
                      <Pick
                        label={`Outside predictor ${i + 1} · optional`}
                        options={["None", ...columns.filter((c) => c !== metricName && c !== eventColumn)]}
                        value={p.column || "None"}
                        onChange={(v) => setPredictors((all) => all.map((x, j) => (j === i ? { ...x, column: v === "None" ? "" : v } : x)))}
                      />
                      {p.column ? (
                        <>
                          <Choice
                            options={[["avg", "Average"], ["sum", "Total"]] as const}
                            value={p.aggregation}
                            onChange={(v) => setPredictors((all) => all.map((x, j) => (j === i ? { ...x, aggregation: v } : x)))}
                          />
                          <Field
                            label={`Future values, one per period (${horizon})`}
                            value={p.future}
                            onChangeText={(v) => setPredictors((all) => all.map((x, j) => (j === i ? { ...x, future: v } : x)))}
                            placeholder="120, 118, 130"
                            keyboardType="numbers-and-punctuation"
                          />
                        </>
                      ) : null}
                    </View>
                  ))}
                  <P muted>Future predictor values are your assumptions. If they are wrong, the forecast will be wrong too.</P>
                </>
              ) : null}
              <Text style={s.label}>Complete source coverage</Text>
              <P muted>Choose a range in which this file has every observation. Monthly ranges start on the first and end on the last day of a month. Missing periods are not filled with zero.</P>
              <DatePicker label="Coverage start" value={start} max={end || undefined} onChange={(v) => { setStart(v); setConfirmed(false); }} />
              <DatePicker label="Coverage end" value={end} min={start || undefined} onChange={(v) => { setEnd(v); setConfirmed(false); }} />
              <Field label="Forecast name" value={name} onChangeText={setName} placeholder={`${metricName} forecast`} maxLength={100} />
              <Toggle label={`Also evaluate a ${frequency === "daily" ? "7-day" : "12-month"} seasonal comparison`} value={seasonal} onChange={setSeasonal} />
              <Toggle label="I confirm the source covers every complete period in this range." value={confirmed} onChange={setConfirmed} />
              <Button label="Create forecast" onPress={create} busy={!!pending} disabled={blocked} />
            </Disclosure>
          ) : null}
        </>
      )}

      {pending ? <Loading label={pending} /> : null}

      {selected ? (
        <>
          <ForecastResult key={`${selected.id}-${comparison?.id ?? ""}`} run={selected} comparison={comparison} exportPath={`${datasetRoot}/forecasts/${selected.id}`} />
          <H>Compare with actual results</H>
          <P muted>Uses the open file, {source.upload.filename}. Pick an updated upload first if needed. The forecast is never retrained by a comparison.</P>
          {ready ? (
            <>
              <DatePicker label="Actual coverage start" value={actualStart} max={actualEnd || undefined} onChange={(v) => { setActualStart(v); setActualConfirmed(false); }} />
              <DatePicker label="Actual coverage end" value={actualEnd} min={actualStart || undefined} onChange={(v) => { setActualEnd(v); setActualConfirmed(false); }} />
              <Toggle label="I confirm this file completely covers these actual periods." value={actualConfirmed} onChange={setActualConfirmed} />
              <Button kind="secondary" label="Compare actual data" onPress={compare} busy={!!pending} disabled={!actualConfirmed} />
            </>
          ) : (
            <P muted>Review this file's meanings before creating a new comparison.</P>
          )}
          {comparisons.length ? (
            <Disclosure title={`Saved actual comparisons (${comparisons.length})`}>
              {comparisons.map((c) => (
                <ListItem
                  key={c.id}
                  title={when(c.created_at)}
                  hint={comparison?.id === c.id ? "Open now" : "Open comparison"}
                  onPress={() =>
                    work("Rechecking saved comparison evidence…", async () => {
                      setComparison(await api<Comparison>(`${datasetRoot}/forecasts/${selected.id}/comparisons/${c.id}`));
                    })
                  }
                />
              ))}
            </Disclosure>
          ) : null}
        </>
      ) : null}

      <H>Your saved forecasts</H>
      <P muted>Private to you. Opening one rechecks its original source evidence.</P>
      {options && !history.length ? <Empty title="No saved forecasts yet." text="Create one above; it will appear here." /> : null}
      {history.map((r) => (
        <ListItem
          key={r.id}
          title={r.name}
          hint={`${r.request.metric} · next ${r.request.horizon} ${r.request.frequency === "daily" ? "days" : "months"}`}
          meta={when(r.created_at)}
          onPress={() => open(r.id)}
        />
      ))}
    </Screen>
  );
}
