/* Use case: Every anomaly check of the website's "Anomalies & decisions" view, on the phone.
What it does: Runs and reopens snapshot (MAD/IQR, optionally per group), trailing-window, seasonal, two-window drift and multi-measure checks, records private reviews of findings and downloads the saved result, showing only the server's exact values. */

import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { api, rootOf, Source } from "../api";
import { useNav } from "../nav";
import { space } from "../theme";
import {
  Button,
  Card,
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
  s,
  when,
  why,
} from "../ui";
import { ExportActions } from "./Forecasts";

type Fraction = { numerator: string; denominator: string; display: string; display_exact: boolean };
type Calibration = { target_false_alarm_rate: string; threshold: string; measured_false_alarm_rate: Record<string, string>; label: string };
type Options = {
  state: string;
  revision_id: string;
  understanding_id: string;
  metrics: { name: string; unit: string }[];
  entities: string[];
  calendar_anomalies?: {
    state: string;
    revision_id: string;
    understanding_id: string;
    date_columns: string[];
    metrics: { name: string; unit: string; aggregations: string[] }[];
    defaults: { coverage_start: string | null; coverage_end: string | null };
  };
  multivariate_anomalies?: { identifiers: string[]; groups: string[] };
};
type RunSummary = { id: string; name: string; kind: string; created_at: string; method_version?: string };
type Review = { id: string; sequence: number; target: string; status: string; note: string; created_at: string };
type Body = {
  current: boolean;
  review_version: number;
  reviews: Review[];
  run: RunSummary & {
    method_version: string;
    request?: { metric: string; aggregation: string; frequency: string };
    result: any;
    evidence: { query_id: string; units: Record<string, string>; result_checksum: string; matching_records?: number };
  };
};
type Method = "snapshot" | "rolling" | "seasonal" | "drift" | "multivariate";

const METHODS: [Method, string][] = [
  ["snapshot", "Unusual values"],
  ["rolling", "Trailing window"],
  ["seasonal", "Seasonal"],
  ["drift", "Two windows"],
  ["multivariate", "Combinations"],
];
const IDS: Record<Exclude<Method, "snapshot">, string[]> = {
  rolling: ["rolling-reference-mad-iqr-v1", "rolling-reference-mad-iqr-calibrated-v1"],
  seasonal: ["seasonal-residual-mad-iqr-v1", "seasonal-residual-mad-iqr-calibrated-v1"],
  drift: ["empirical-window-distance-v1", "empirical-window-distance-calibrated-v1"],
  multivariate: ["reference-mahalanobis-squared-v1", "reference-mahalanobis-calibrated-v1"],
};
const ROUTE: Record<Method, string> = {
  snapshot: "anomalies",
  rolling: "rolling-anomalies",
  seasonal: "seasonal-anomalies",
  drift: "distribution-drift",
  multivariate: "multivariate-anomalies",
};
const TARGETS: [string, string][] = [
  ["", "No target · use my threshold"],
  ["0.05", "About 5 in 100 flagged"],
  ["0.01", "About 1 in 100 flagged"],
  ["0.005", "About 1 in 200 flagged"],
];
const STATUSES: [string, string][] = [
  ["investigate", "Investigate"],
  ["expected", "Expected"],
  ["data_issue", "Data issue"],
  ["dismissed", "Dismiss"],
];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const fraction = (v: Fraction | null | undefined) => (v ? `${v.display_exact ? "" : "≈ "}${v.display} (${v.numerator}/${v.denominator})` : "—");
const words = (v: string) => v.replace(/_/g, " ");

function methodOf(run: RunSummary): Method | null {
  if (run.kind === "robust_distribution") return "snapshot";
  for (const [key, ids] of Object.entries(IDS)) if (ids.includes(run.method_version ?? "")) return key as Method;
  return null;
}

function PickPairs({ label, options, value, onChange }: { label: string; options: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <Pick
      label={label}
      options={options.map(([, text]) => text)}
      value={options.find(([key]) => key === value)?.[1] ?? ""}
      onChange={(text) => onChange(options.find(([, t]) => t === text)?.[0] ?? "")}
    />
  );
}

function CalibrationNote({ value }: { value?: Calibration }) {
  if (!value) return null;
  const rates = Object.entries(value.measured_false_alarm_rate)
    .map(([family, rate]) => `${words(family)} ${rate}`)
    .join(" · ");
  return (
    <P muted>
      False-alarm target {value.target_false_alarm_rate} → threshold {value.threshold}. Measured on synthetic unchanged data: {rates}. {value.label}
    </P>
  );
}

function ReviewForm({ findings, pending, onReview }: { findings: [string, string][]; pending: boolean; onReview: (target: string, status: string, note: string) => Promise<boolean> }) {
  const [target, setTarget] = useState(findings[0]?.[0] ?? "");
  const [status, setStatus] = useState("investigate");
  const [note, setNote] = useState("");
  if (!findings.length) return <P muted>No findings met this rule. That does not prove there are no other unusual values.</P>;
  return (
    <View style={{ gap: space(3) }}>
      <Text style={s.label}>Review a finding</Text>
      <PickPairs label="Finding" options={findings} value={target} onChange={setTarget} />
      <PickPairs label="Your decision" options={STATUSES} value={status} onChange={setStatus} />
      <Field label="Reason" value={note} onChangeText={setNote} multiline maxLength={1000} />
      <Button
        kind="secondary"
        label="Save private review"
        busy={pending}
        disabled={!target || !note.trim()}
        onPress={async () => {
          if (await onReview(target, status, note.trim())) setNote("");
        }}
      />
      <P muted>A review records your judgement. It never changes source data or calls another system.</P>
    </View>
  );
}

function ResultView({ body, datasetRoot, pending, onReplay, onReview }: { body: Body; datasetRoot: string; pending: boolean; onReplay: () => void; onReview: (target: string, status: string, note: string) => Promise<boolean> }) {
  const r = body.run.result;
  const method = methodOf(body.run);
  const metric = body.run.request?.metric ?? "";
  const unit = body.run.evidence.units[metric] ?? "";
  let detail = null;
  let findings: [string, string][] = [];
  if (method === "snapshot") {
    findings = r.findings.map((f: any) => [f.id, `${f.segment ? `${f.segment} · ` : ""}${f.value} · ${f.count} records`]);
    detail = (
      <>
        <Line label="Records flagged" value={`${r.flagged_records} of ${r.sample_count}`} />
        <Line label="Median reference" value={r.baseline ?? "Separate baseline for each group"} />
        <Line label="Method" value={r.method} />
        <Line label="Threshold" value={r.threshold} />
        <Line label="Minimum difference" value={r.materiality} />
        {r.groups ? (
          <>
            <P muted>
              {r.covered_records} records evaluated; {r.excluded_records} excluded. Excluded records were not judged normal.
            </P>
            <Table
              columns={["Group", "Status", "Complete", "Missing", "Median"]}
              rows={r.groups.map((g: any) => [g.segment ?? "Missing group", words(g.status), g.sample_count, g.missing_records, g.baseline ?? "Not evaluated"])}
            />
          </>
        ) : null}
        <CalibrationNote value={r.calibration} />
        {r.findings.length ? (
          <Table
            columns={[...(r.groups ? ["Group"] : []), "Value", "Records", "Difference from median", "Score · not probability"]}
            rows={r.findings.map((f: any) => [...(r.groups ? [f.segment] : []), f.value, f.count, f.absolute_difference, f.score ?? "Unavailable · degenerate baseline"])}
          />
        ) : null}
        <P muted>Findings show repeated values, not individual row identities.</P>
      </>
    );
  } else if (method === "rolling" || method === "seasonal") {
    findings = r.findings.map((f: any) => [f.id, f.period || "Whole window comparison"]);
    detail = (
      <>
        <Line label="Periods checked" value={r.evaluated_periods} />
        <Line label="Periods to review" value={r.flagged_periods} />
        {method === "rolling" ? <Line label="Earlier observations per reference" value={r.reference_window} /> : <Line label="Training ends" value={r.reference.training_end} />}
        <Line label="Threshold" value={r.threshold} />
        <Line label={`Minimum difference (${unit})`} value={r.materiality} />
        <CalibrationNote value={r.calibration} />
        <Text style={[s.label, { marginTop: space(3) }]}>Observed values ({unit})</Text>
        <Trend rows={r.history.map((h: any) => ({ label: h.period, value: h.actual }))} />
        <P muted>
          {method === "rolling"
            ? "Each reference uses earlier observations only. A repeated change can move the reference. Flags do not prove errors."
            : "An isolated spike can produce an opposite flag one cycle later. A sustained change may become the seasonal reference."}
        </P>
        {r.findings.length ? (
          <Table
            columns={["Finding", "Observed", "Reference", "Difference", "Score (not probability)"]}
            rows={r.findings.map((f: any) => [f.period || "Whole window", f.value ?? null, f.baseline ?? null, f.absolute_difference ?? null, f.score ?? null])}
          />
        ) : null}
        <Disclosure title="Every period and its exact reference">
          <Table
            columns={["Period", "Observed", "Phase", "Expected", "Difference", "Score", "Flagged"]}
            rows={r.history.map((h: any) => [h.period, h.actual, h.phase, h.expected, h.absolute_difference, h.score, h.flagged === null ? "—" : h.flagged ? "Yes" : "No"])}
            limit={400}
          />
        </Disclosure>
      </>
    );
  } else if (method === "drift") {
    findings = r.findings.map((f: any) => [f.id, f.period || "Whole window comparison"]);
    detail = (
      <>
        <Notice text={`${r.review_flag ? "The two-window difference meets your review rule." : "This comparison does not meet your review rule."} This does not prove a cause or an error.`} />
        <Line label="Cumulative share separation" value={fraction(r.maximum_cdf_separation)} />
        <Line label={`Average distribution distance (${unit})`} value={fraction(r.wasserstein_distance)} />
        <Line label={`Median change (${unit})`} value={r.median_change} />
        <CalibrationNote value={r.calibration} />
        <Table
          columns={["Window", "Start", "End", "Periods", "Minimum", "Median", "Maximum"]}
          rows={(["reference", "comparison"] as const).map((w) => [w, r.windows[w].start, r.windows[w].end, r.windows[w].count, r.windows[w].minimum, r.windows[w].median, r.windows[w].maximum])}
        />
        <Disclosure title="Exact distribution counts">
          <Table
            columns={["Value", "Reference count", "Comparison count", "Reference share", "Comparison share", "Share gap"]}
            rows={r.distribution.map((d: any) => [d.value, d.reference_count, d.comparison_count, fraction(d.reference_cdf), fraction(d.comparison_cdf), fraction(d.absolute_cdf_difference)])}
            limit={400}
          />
        </Disclosure>
      </>
    );
  } else if (method === "multivariate") {
    findings = r.findings.map((f: any) => [f.id, f.record_id]);
    const compared = r.records.filter((row: any) => row.phase === "comparison");
    detail = (
      <>
        <Line label="Reference records" value={r.reference_count} />
        <Line label="Comparison records" value={r.evaluated_records} />
        <Line label="Records to review" value={r.flagged_records} />
        <Line label="Threshold" value={fraction(r.threshold)} />
        <P muted>
          Only “{r.reference_label}” fitted the reference. “{r.comparison_label}” records are scored against it. Larger squared distances are more unusual; they are not probabilities.
        </P>
        <CalibrationNote value={r.calibration} />
        <Table columns={["Record", "Squared distance", "Flagged"]} rows={compared.map((row: any) => [row.record_id, row.squared_distance ? fraction(row.squared_distance) : null, row.flagged ? "Yes" : "No"])} />
        <Disclosure title="Every selected record">
          <Table
            columns={["Record", "Group", ...r.metrics.map((m: string) => `${m} (${body.run.evidence.units[m] ?? ""})`), "Flagged"]}
            rows={r.records.map((row: any) => [row.record_id, row.cohort, ...r.metrics.map((m: string) => row.values[m]), row.flagged === null ? "—" : row.flagged ? "Yes" : "No"])}
            limit={400}
          />
        </Disclosure>
      </>
    );
  }
  return (
    <Receipt title={body.run.name} kicker="Saved check · private" stamp={body.current ? "Current" : "Historical"} stampTone={body.current ? "field" : "muted"} footer={`Method ${body.run.method_version} · ${when(body.run.created_at)}`}>
      <P muted>{body.current ? "Current source and meanings." : "Historical source or meanings: review current data before acting."}</P>
      {detail}
      <View style={{ marginTop: space(3), gap: space(3) }}>
        <ReviewForm key={body.review_version} findings={findings} pending={pending} onReview={onReview} />
        <Disclosure title={`Review history (${body.reviews.length})`}>
          {body.reviews.length ? body.reviews.map((rv) => <Line key={rv.id} label={`${rv.sequence}. ${words(rv.status)} · ${rv.note}`} value={when(rv.created_at)} />) : <P muted>Not reviewed yet.</P>}
        </Disclosure>
        <Disclosure title="Limits and source evidence">
          <Lines items={r.limitations} />
          {Object.entries(body.run.evidence.units).map(([k, v]) => (
            <Line key={k} label={k} value={v} />
          ))}
          <Line label="Query receipt" value={body.run.evidence.query_id} />
          <Line label="Result checksum" value={body.run.evidence.result_checksum} />
        </Disclosure>
        <ExportActions path={`${datasetRoot}/analyses/${body.run.id}/export?kind=anomaly`} label="anomaly check" chart={findings.length > 0} />
        <Button kind="ghost" label="Replay original evidence" onPress={onReplay} disabled={pending} />
      </View>
    </Receipt>
  );
}

export function AnomaliesScreen({ source }: { source: Source }) {
  const nav = useNav();
  const root = rootOf(source);
  const datasetRoot = `/workspaces/${source.workspaceId}/datasets/${source.datasetId}`;
  const runsRoot = `${datasetRoot}/decision-analysis`;
  const [options, setOptions] = useState<Options | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [selected, setSelected] = useState<Body | null>(null);
  const [method, setMethod] = useState<Method>("snapshot");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [name, setName] = useState("");
  const [metric, setMetric] = useState("");
  const [segment, setSegment] = useState("");
  const [support, setSupport] = useState("8");
  const [threshold, setThreshold] = useState("3.5");
  const [target, setTarget] = useState("");
  const [materiality, setMateriality] = useState("0");
  const [filter, setFilter] = useState("");
  const [filterValue, setFilterValue] = useState("");
  const [dateColumn, setDateColumn] = useState("");
  const [frequency, setFrequency] = useState("daily");
  const [aggregation, setAggregation] = useState("sum");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [boundary, setBoundary] = useState("");
  const [comparisonStart, setComparisonStart] = useState("");
  const [comparisonEnd, setComparisonEnd] = useState("");
  const [windowSize, setWindowSize] = useState("20");
  const [seasonalRef, setSeasonalRef] = useState("adjacent");
  const [metrics, setMetrics] = useState<string[]>([]);
  const [identifier, setIdentifier] = useState("");
  const [group, setGroup] = useState("");
  const [reference, setReference] = useState("");
  const [comparison, setComparison] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const load = () =>
    Promise.all([api<Options>(`${root}/decision-analysis/options`), api<RunSummary[]>(runsRoot)]).then(([o, r]) => {
      setOptions(o);
      setRuns(r);
    });

  useEffect(() => {
    load().catch((cause) => setError(why(cause, "Could not load analysis options.")));
  }, [root]);

  function change(next: Method) {
    setMethod(next);
    setSelected(null);
    setConfirmed(false);
    setError("");
    setMessage("");
    setThreshold(next === "drift" ? "0.2" : next === "multivariate" ? "9" : "3.5");
    setTarget("");
  }

  async function work(label: string, action: () => Promise<void>) {
    if (pending) return false;
    setPending(label);
    setError("");
    setMessage("");
    try {
      await action();
      return true;
    } catch (cause) {
      setError(why(cause, "This check could not complete."));
      return false;
    } finally {
      setPending("");
    }
  }

  const calendar = options?.calendar_anomalies;
  const multi = options?.multivariate_anomalies;
  const calendarMetric = metric && calendar?.metrics.some((m) => m.name === metric) ? metric : calendar?.metrics[0]?.name ?? "";
  const metricName = metric && options?.metrics.some((m) => m.name === metric) ? metric : options?.metrics[0]?.name ?? "";
  const unitOf = (name: string) => options?.metrics.find((m) => m.name === name)?.unit ?? calendar?.metrics.find((m) => m.name === name)?.unit ?? "";
  const allowed: string[] = calendar?.metrics.find((m) => m.name === calendarMetric)?.aggregations.filter((a) => a === "sum" || a === "avg") ?? [];
  const calculation = allowed.includes(aggregation) ? aggregation : allowed[0] ?? "sum";
  const timeName = dateColumn || calendar?.date_columns[0] || "";
  const idColumn = identifier || multi?.identifiers[0] || "";
  const groupColumn = group || multi?.groups[0] || "";
  const filters = filter ? [{ column: filter, operator: "eq", value: filterValue }] : [];

  function body(): Record<string, unknown> | string {
    if (!options) return "Options are still loading.";
    if (method === "snapshot")
      return {
        name: name.trim() || "Unusual values",
        revision_id: options.revision_id,
        understanding_id: options.understanding_id,
        filters,
        metric: metricName,
        threshold: target ? "3.5" : threshold,
        materiality,
        segment_column: segment || null,
        minimum_segment_size: Number(support),
        ...(target ? { target_false_alarm_rate: target } : {}),
      };
    if (method === "multivariate") {
      if (metrics.length < 2) return "Pick two to four measures.";
      if (!reference.trim() || !comparison.trim() || reference === comparison) return "Name two different groups.";
      return {
        name: name.trim() || "Unusual combinations",
        model: target ? IDS.multivariate[1] : IDS.multivariate[0],
        ...(target ? { target_false_alarm_rate: target } : {}),
        revision_id: options.revision_id,
        understanding_id: options.understanding_id,
        metrics,
        identifier_column: idColumn,
        cohort_column: groupColumn,
        reference_label: reference.trim(),
        comparison_label: comparison.trim(),
        threshold: target ? "9" : threshold,
        filters: [],
      };
    }
    if (!calendar) return "Calendar checks are not available for this file.";
    const dates = method === "drift" ? [start, end, comparisonStart, comparisonEnd] : [start, end, boundary];
    if (dates.some((d) => !DATE.test(d))) return "Enter every date as YYYY-MM-DD.";
    const ids = IDS[method];
    const common = {
      name: name.trim() || (method === "rolling" ? "Trailing-window unusual values" : method === "seasonal" ? "Seasonal unusual values" : "Two-window comparison"),
      model: target ? ids[1] : ids[0],
      ...(target ? { target_false_alarm_rate: target } : {}),
      revision_id: calendar.revision_id,
      understanding_id: calendar.understanding_id,
      metric: calendarMetric,
      time_column: timeName,
      aggregation: calculation,
      frequency,
      coverage_confirmed: confirmed,
      materiality,
      filters,
    };
    if (method === "rolling")
      return {
        ...common,
        coverage_start: start,
        coverage_end: end,
        evaluation_start: boundary,
        reference_window: Number(windowSize),
        season_length: seasonalRef === "adjacent" ? 1 : frequency === "daily" ? 7 : 12,
        threshold: target ? "3.5" : threshold,
      };
    if (method === "seasonal")
      return { ...common, coverage_start: start, coverage_end: end, training_end: boundary, season_length: frequency === "daily" ? 7 : 12, threshold: target ? "3.5" : threshold };
    return { ...common, reference_start: start, reference_end: end, comparison_start: comparisonStart, comparison_end: comparisonEnd, ...(target ? {} : { minimum_cdf_separation: threshold }) };
  }

  function create() {
    const value = body();
    if (typeof value === "string") return setError(value);
    work("Checking every value and saving private evidence…", async () => {
      const result = await api<Body>(`${root}/decision-analysis/${ROUTE[method]}`, { body: value });
      setSelected(result);
      setConfirmed(false);
      setMessage("Saved privately. The source data has not changed.");
      setRuns(await api<RunSummary[]>(runsRoot).catch(() => runs));
    });
  }

  const open = (id: string) =>
    work("Replaying the original private evidence…", async () => {
      setSelected(await api<Body>(`${runsRoot}/${id}`));
      setMessage("The original result and its receipts were verified.");
    });

  const review = (finding: string, status: string, note: string) =>
    work("Recording your review…", async () => {
      if (!selected) return;
      setSelected(
        await api<Body>(`${runsRoot}/${selected.run.id}/reviews`, { body: { target: finding, status, note, expected_version: selected.review_version } }),
      );
      setMessage("Review saved. No source values or rules changed.");
    });

  const saved = runs.filter((r) => methodOf(r) === method);
  const needsConfirm = method !== "snapshot";
  const ready =
    method === "snapshot"
      ? options?.state === "ready"
      : method === "multivariate"
        ? options?.state === "ready" && !!multi?.identifiers.length && !!multi?.groups.length
        : calendar?.state === "ready";
  const notReady =
    method === "multivariate"
      ? "Confirm a unique record identifier, a group field and fixed units for at least two measures first."
      : method === "snapshot"
        ? "Review meanings and give every measure a fixed unit before this check."
        : "A confirmed date column and a measure with a fixed unit are needed. Files without dates can still use Unusual values.";

  return (
    <Screen kicker="Private evidence · human review" title="Unusual values" onBack={nav.back}>
      <P muted>Statistical findings need your context. A flag asks for a look; it never proves an error, a cause or fraud.</P>
      <Pick label="Check" options={METHODS.map(([, t]) => t)} value={METHODS.find(([k]) => k === method)?.[1] ?? ""} onChange={(t) => change(METHODS.find(([, x]) => x === t)?.[0] ?? "snapshot")} />
      <ErrorText text={error} />
      <Notice text={message} tone="success" />
      {!options ? (
        error ? <Button kind="secondary" label="Try again" onPress={() => load().catch((c) => setError(why(c, "Could not load analysis options.")))} /> : <Loading label="Loading your measures…" />
      ) : !ready ? (
        <Card>
          <P>{notReady}</P>
          <P muted>Open the file's questions from Analytics to review meanings.</P>
        </Card>
      ) : (
        <Disclosure title="Set up and save a check" initiallyOpen>
          <Field label="Name (optional)" value={name} onChangeText={setName} maxLength={100} />
          {method === "snapshot" ? (
            <>
              <Pick label="Measure to inspect" options={options.metrics.map((m) => m.name)} value={metricName} onChange={setMetric} />
              <Pick label="Compare within group" options={["Whole population", ...options.entities]} value={segment || "Whole population"} onChange={(v) => setSegment(v === "Whole population" ? "" : v)} />
              {segment ? <Field label="Minimum complete records per group (8–1000)" value={support} onChangeText={setSupport} keyboardType="number-pad" maxLength={4} /> : null}
            </>
          ) : method === "multivariate" && multi ? (
            <>
              <Pick label="Unique record identifier" options={multi.identifiers} value={idColumn} onChange={setIdentifier} />
              <Pick label="Group field" options={multi.groups} value={groupColumn} onChange={setGroup} />
              <Text style={s.label}>Two to four measures</Text>
              {options.metrics.map((m) => (
                <Toggle
                  key={m.name}
                  label={`${m.name} · ${m.unit}`}
                  value={metrics.includes(m.name)}
                  onChange={(on) => setMetrics((all) => (on ? (all.length >= 4 ? all : [...all, m.name]) : all.filter((x) => x !== m.name)))}
                />
              ))}
              <Field label="Reference group equals" value={reference} onChangeText={setReference} maxLength={200} />
              <Field label="Comparison group equals" value={comparison} onChangeText={setComparison} maxLength={200} />
              <P muted>Use exact group names. The reference needs 30–500 complete records; both groups together at most 1,000.</P>
            </>
          ) : calendar ? (
            <>
              <Pick label="Measure" options={calendar.metrics.map((m) => m.name)} value={calendarMetric} onChange={setMetric} />
              <Pick label="Date field" options={calendar.date_columns} value={timeName} onChange={setDateColumn} />
              <PickPairs label="Period size" options={[["daily", "Daily"], ["monthly", "Monthly"]]} value={frequency} onChange={(v) => { setFrequency(v); setConfirmed(false); }} />
              <PickPairs label="Calculation per period" options={allowed.map((a) => [a, a === "sum" ? "Total" : "Average"] as [string, string])} value={calculation} onChange={setAggregation} />
              <P muted>
                Choose dates you know are complete. Gaps are refused, never filled with zero.
                {calendar.defaults.coverage_start ? ` Observed dates: ${calendar.defaults.coverage_start} to ${calendar.defaults.coverage_end}.` : ""}
              </P>
              <Field label={method === "drift" ? "Reference window starts (YYYY-MM-DD)" : "Coverage starts (YYYY-MM-DD)"} value={start} onChangeText={(v) => { setStart(v); setConfirmed(false); }} autoCapitalize="none" maxLength={10} />
              <Field label={method === "drift" ? "Reference window ends" : "Coverage ends"} value={end} onChangeText={(v) => { setEnd(v); setConfirmed(false); }} autoCapitalize="none" maxLength={10} />
              {method === "drift" ? (
                <>
                  <Field label="Comparison window starts" value={comparisonStart} onChangeText={(v) => { setComparisonStart(v); setConfirmed(false); }} autoCapitalize="none" maxLength={10} />
                  <Field label="Comparison window ends" value={comparisonEnd} onChangeText={(v) => { setComparisonEnd(v); setConfirmed(false); }} autoCapitalize="none" maxLength={10} />
                </>
              ) : (
                <Field label={method === "rolling" ? "First period to evaluate" : "Last training period"} value={boundary} onChangeText={(v) => { setBoundary(v); setConfirmed(false); }} autoCapitalize="none" maxLength={10} />
              )}
              {method === "rolling" ? (
                <>
                  <Field label="Earlier observations in each reference (20–120)" value={windowSize} onChangeText={setWindowSize} keyboardType="number-pad" maxLength={3} />
                  <PickPairs
                    label="Comparable periods"
                    options={[["adjacent", "Every earlier period"], ["seasonal", frequency === "daily" ? "Same weekday only" : "Same month each year"]]}
                    value={seasonalRef}
                    onChange={(v) => { setSeasonalRef(v); setConfirmed(false); }}
                  />
                </>
              ) : null}
            </>
          ) : null}
          <PickPairs label="False-alarm target · sets the threshold" options={TARGETS} value={target} onChange={(v) => { setTarget(v); setConfirmed(false); }} />
          {!target ? (
            <Field
              label={method === "drift" ? "Minimum cumulative share separation (0–1)" : method === "multivariate" ? "Squared-distance review threshold" : "Unusualness threshold (3–10)"}
              value={threshold}
              onChangeText={setThreshold}
              keyboardType="decimal-pad"
              maxLength={20}
            />
          ) : null}
          {method !== "multivariate" ? (
            <Field
              label={`${method === "drift" ? "Minimum average distribution distance" : "Minimum difference from the reference"}${unitOf(method === "snapshot" ? metricName : calendarMetric) ? ` (${unitOf(method === "snapshot" ? metricName : calendarMetric)})` : ""}`}
              value={materiality}
              onChangeText={setMateriality}
              keyboardType="decimal-pad"
              maxLength={40}
            />
          ) : null}
          {method !== "multivariate" ? (
            <Disclosure title="Optional population filter">
              <Pick label="Include only this group" options={["All rows", ...options.entities]} value={filter || "All rows"} onChange={(v) => setFilter(v === "All rows" ? "" : v)} />
              {filter ? <Field label="Group equals" value={filterValue} onChangeText={setFilterValue} maxLength={200} /> : null}
            </Disclosure>
          ) : null}
          <P muted>A threshold is an exploratory review rule, not a probability or guaranteed error rate.</P>
          {needsConfirm ? (
            <Toggle
              label={
                method === "multivariate"
                  ? "I confirm these groups and measures describe the same population, and a high distance only asks for review."
                  : "I confirm these windows contain complete periods for the same measure, unit and population. No missing period should be treated as zero."
              }
              value={confirmed}
              onChange={setConfirmed}
            />
          ) : null}
          <Button label="Calculate and save privately" onPress={create} busy={!!pending} disabled={(needsConfirm && !confirmed) || (method === "snapshot" && !metricName)} />
        </Disclosure>
      )}
      {pending ? <Loading label={pending} /> : null}
      {selected ? <ResultView key={`${selected.run.id}-${selected.review_version}`} body={selected} datasetRoot={datasetRoot} pending={!!pending} onReplay={() => open(selected.run.id)} onReview={review} /> : null}
      <H>Your saved checks</H>
      <P muted>Only you can view these runs and reviews, even in a shared workspace.</P>
      {options && !saved.length ? <Empty title="Nothing saved for this check yet." /> : null}
      {saved.map((r) => (
        <ListItem key={r.id} title={r.name} meta={when(r.created_at)} onPress={() => open(r.id)} />
      ))}
    </Screen>
  );
}
