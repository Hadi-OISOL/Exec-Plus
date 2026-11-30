/* Use case: "Explain a change" on the phone: which categories drove the difference between two periods or two file snapshots.
What it does: Builds the website's contribution study (optional volume/mix/revenue-per-unit split and "also rank by" fields), saves it through /studies, reopens saved contribution studies and shows the server's exact contributions, coverage and supporting records. */

import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { api, rootOf, Source } from "../api";
import { useNav } from "../nav";
import { space } from "../theme";
import {
  Button,
  Card,
  Choice,
  Disclosure,
  Empty,
  ErrorText,
  Field,
  Figure,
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
  s,
  when,
  why,
} from "../ui";
import { ExportActions } from "./Forecasts";

type Views = { state: string; revision_id: string; understanding_id: string; columns?: { name: string; role: string }[]; date_columns?: string[] };
type Exact = { display: string; numerator: string; denominator: string; display_exact: boolean };
type Coverage = { present: boolean; rows: number; measured: number; missing: number; total: Exact | null };
type Contribution = {
  baseline_total: Exact | null;
  comparison_total: Exact | null;
  net_change: Exact | null;
  reconciled: boolean;
  rows: { segment: string | null; baseline: Coverage; comparison: Coverage; delta: Exact | null; percent_of_net: Exact | null; status: string }[];
  pvm: { order: string; state: string; limitation: string; totals: Record<string, Exact>; components: { segment: string | null; volume: Exact; mix: Exact; unit_revenue: Exact }[] } | null;
  root_cause?: {
    state: string;
    limitation: string;
    fields: { field: string; members: number; state: string; top_member?: string | null; top_delta?: Exact; concentration?: Exact; top_share_of_net?: Exact | null }[];
    drilldown: { within_field: string; within_member: string | null; field: string; rows: { member: string | null; delta: Exact }[]; reconciled: boolean } | null;
  };
};
type Version = { id: string; number: number; question: string; created_at: string; method: { kind: string } };
type Study = { id: string; name: string; shared: boolean; versions: Version[] };
type Result = {
  study: Study;
  version: Version;
  sample_count: number;
  unit: string;
  limitations: string[];
  results: { columns: string[]; rows: unknown[][]; records_analyzed: number }[];
  contribution?: Contribution;
};
type Fields = { column: string; segment: string; quantity_column: string; dimensions: string[] };
type Named = { id: string; name: string };
type Upload = { id: string; filename: string; created_at: string };

const blank = (): Fields => ({ column: "", segment: "", quantity_column: "", dimensions: [] });
const shown = (v: Exact | null | undefined) => v?.display ?? "Not defined";
const frac = (v: Exact) => `${v.numerator}/${v.denominator}`;
const member = (v: string | null | undefined) => v ?? "Missing value";
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

function monthWindows(month: string, against: "previous" | "year") {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return null;
  const year = Number(match[1]);
  const current = Number(match[2]);
  if (current < 1 || current > 12) return null;
  const [y, m] = against === "year" ? [year - 1, current] : current === 1 ? [year - 1, 12] : [year, current - 1];
  return [`${y}-${pad(m)}-01`, `${y}-${pad(m)}-${pad(lastDay(y, m))}`, `${year}-${pad(current)}-01`, `${year}-${pad(current)}-${pad(lastDay(year, current))}`];
}

function FieldChoices({ title, views, fields, setFields, decompose }: { title: string; views: Views; fields: Fields; setFields: (f: Fields) => void; decompose: boolean }) {
  const metrics = views.columns?.filter((c) => c.role === "metric").map((c) => c.name) ?? [];
  const categories = views.columns?.filter((c) => ["dimension", "ordinal"].includes(c.role)).map((c) => c.name) ?? [];
  return (
    <View style={{ gap: space(3) }}>
      <Text style={s.label}>{title}</Text>
      <Pick label="Amount" options={metrics} value={fields.column} onChange={(column) => setFields({ ...fields, column })} />
      <Pick label="Category" options={categories} value={fields.segment} onChange={(segment) => setFields({ ...fields, segment, dimensions: fields.dimensions.filter((d) => d !== segment) })} />
      {decompose ? <Pick label="Quantity" options={metrics.filter((c) => c !== fields.column)} value={fields.quantity_column} onChange={(quantity_column) => setFields({ ...fields, quantity_column })} /> : null}
      {fields.segment
        ? [0, 1, 2]
            .filter((i) => i <= fields.dimensions.length)
            .map((i) => (
              <Pick
                key={i}
                label={`Also rank by ${i + 1}`}
                options={["Not used", ...categories.filter((c) => c !== fields.segment && !fields.dimensions.slice(0, i).includes(c))]}
                value={fields.dimensions[i] ?? "Not used"}
                onChange={(v) => setFields({ ...fields, dimensions: v === "Not used" ? fields.dimensions.slice(0, i) : [...fields.dimensions.slice(0, i), v] })}
              />
            ))
        : null}
    </View>
  );
}

function ContributionResult({ value, workspacePath }: { value: Result; workspacePath: string }) {
  const c = value.contribution;
  const unit = value.unit;
  const rc = c?.root_cause;
  return (
    <Receipt title={value.study.name} kicker={`Study · version ${value.version.number}`} stamp="Exact" footer={`${value.sample_count} matching records · ${when(value.version.created_at)}`}>
      <P>{value.version.question}</P>
      {c ? (
        <>
          <View style={[s.row, { gap: space(4), marginTop: space(2) }]}>
            <Figure label="Baseline" value={shown(c.baseline_total)} unit={unit} size={22} />
            <Figure label="Comparison" value={shown(c.comparison_total)} unit={unit} size={22} />
            <Figure label="Recorded change" value={shown(c.net_change)} unit={unit} size={22} />
          </View>
          <P muted>
            {c.reconciled ? "The category contributions add up exactly to the recorded change." : "Missing measurements prevent a complete reconciliation. Undefined amounts stay visible."} These are observed contributions, not proven causes.
          </P>
          <Table
            columns={["Category", "Baseline", "Comparison", "Change", "% of net", "Status"]}
            rows={c.rows.map((r) => [member(r.segment), shown(r.baseline.total), shown(r.comparison.total), shown(r.delta), shown(r.percent_of_net), r.status])}
          />
          {rc ? (
            <View style={{ marginTop: space(3), gap: space(2) }}>
              <Text style={s.label}>Where the change is concentrated · accounting attribution, not cause</Text>
              {rc.state === "undefined_missing_values" ? (
                <P muted>Some amounts are missing, so fields cannot be ranked without guessing.</P>
              ) : rc.state === "no_change" ? (
                <P muted>No field shows any recorded movement between the two populations.</P>
              ) : (
                <>
                  <Table
                    columns={["Rank", "Field", "Top member", `Top change (${unit})`, "Concentration", "Share of net"]}
                    rows={rc.fields.map((f, i) =>
                      f.state === "ranked"
                        ? [i + 1, f.field, member(f.top_member), shown(f.top_delta), shown(f.concentration), shown(f.top_share_of_net)]
                        : [null, f.field, f.state === "no_movement" ? "No change in this field" : f.state === "too_many_groups" ? "More than 128 members; not ranked" : f.state, null, null, null],
                    )}
                  />
                  {rc.drilldown ? (
                    <>
                      <Text style={s.label}>
                        Inside {rc.drilldown.within_field} = {member(rc.drilldown.within_member)}, by {rc.drilldown.field}
                      </Text>
                      <Table columns={[rc.drilldown.field, `Change (${unit})`, "Exact change"]} rows={rc.drilldown.rows.map((r) => [member(r.member), r.delta.display, frac(r.delta)])} />
                      <P muted>{rc.drilldown.reconciled ? "The server checked that these members add back exactly to the top member's change." : "These members do not add back to the top member's change. Treat this drilldown as incomplete."}</P>
                    </>
                  ) : null}
                </>
              )}
              <P muted>{rc.limitation}</P>
            </View>
          ) : null}
          <View style={{ marginTop: space(3) }}>
            <Disclosure title="Coverage and exact values">
              <Table
                columns={["Category", "Baseline measured / rows", "Comparison measured / rows", "Exact change"]}
                rows={c.rows.map((r) => [member(r.segment), `${r.baseline.measured} / ${r.baseline.rows}`, `${r.comparison.measured} / ${r.comparison.rows}`, r.delta ? frac(r.delta) : null])}
              />
              <P muted>An absent category has no records on that side. Percentages use the signed net change and can exceed 100%.</P>
            </Disclosure>
            {c.pvm ? (
              <Disclosure title="Volume, mix and revenue per unit">
                <P muted>
                  Order: {c.pvm.order}. {c.pvm.limitation}
                </P>
                {c.pvm.state === "no_matched_products" ? <P muted>No category appears on both sides. Only entries and exits can be compared.</P> : null}
                <Table columns={["Component", "Contribution", "Exact fraction"]} rows={Object.entries(c.pvm.totals).map(([k, v]) => [k.replace(/_/g, " "), v.display, frac(v)])} />
                <Table columns={["Category", "Volume", "Mix", "Revenue per unit"]} rows={c.pvm.components.map((r) => [member(r.segment), frac(r.volume), frac(r.mix), frac(r.unit_revenue)])} />
              </Disclosure>
            ) : null}
            <Disclosure title="Supporting records">
              {value.results.map((r, i) => (
                <View key={i}>
                  <Text style={s.label}>{i === 0 ? "Baseline records" : "Comparison records"}</Text>
                  <Table columns={r.columns} rows={r.rows} />
                </View>
              ))}
            </Disclosure>
            <Disclosure title="Limits">
              <Lines items={value.limitations} />
            </Disclosure>
            <ExportActions path={`${workspacePath}/study-versions/${value.version.id}/export`} label="change explanation" chart={c.rows.some((r) => r.delta !== null)} />
          </View>
        </>
      ) : (
        <Lines items={value.limitations} />
      )}
    </Receipt>
  );
}

export function DriversScreen({ source }: { source: Source }) {
  const nav = useNav();
  const root = rootOf(source);
  const workspacePath = `/workspaces/${source.workspaceId}`;
  const datasetPath = `${workspacePath}/datasets/${source.datasetId}`;
  const [views, setViews] = useState<Views | null>(null);
  const [studies, setStudies] = useState<Study[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [mode, setMode] = useState<"period" | "dataset">("period");
  const [datasets, setDatasets] = useState<Named[]>([]);
  const [datasetId, setDatasetId] = useState("");
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [uploadId, setUploadId] = useState("");
  const [otherViews, setOtherViews] = useState<Views | null>(null);
  const [left, setLeft] = useState<Fields>(blank);
  const [right, setRight] = useState<Fields>(blank);
  const [dateColumn, setDateColumn] = useState("");
  const [dates, setDates] = useState(["", "", "", ""]);
  const [month, setMonth] = useState("");
  const [against, setAgainst] = useState<"previous" | "year">("previous");
  const [decompose, setDecompose] = useState(false);
  const [additive, setAdditive] = useState(false);
  const [name, setName] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadStudies = () => api<Study[]>(`${datasetPath}/studies`).then(setStudies);

  useEffect(() => {
    api<Views>(`${root}/adaptive-views`)
      .then(setViews)
      .catch((c) => setError(why(c, "Could not load this file's fields.")));
    loadStudies().catch(() => undefined);
  }, [root]);

  useEffect(() => {
    if (mode !== "dataset") return;
    api<Named[]>(`${workspacePath}/datasets`).then(setDatasets).catch((c) => setError(why(c, "Could not list files.")));
  }, [mode]);

  useEffect(() => {
    if (!datasetId) return;
    api<Upload[]>(`${workspacePath}/datasets/${datasetId}/uploads`).then(setUploads).catch((c) => setError(why(c, "Could not list snapshots.")));
  }, [datasetId]);

  useEffect(() => {
    if (!datasetId || !uploadId) return;
    api<Views>(`${workspacePath}/datasets/${datasetId}/uploads/${uploadId}/adaptive-views`).then(setOtherViews).catch((c) => setError(why(c, "Could not read that snapshot.")));
  }, [datasetId, uploadId]);

  async function work(label: string, action: () => Promise<void>) {
    if (pending) return;
    setPending(label);
    setError("");
    setMessage("");
    try {
      await action();
    } catch (cause) {
      setError(why(cause, "This comparison could not complete."));
    } finally {
      setPending("");
    }
  }

  const valid = (f: Fields) => !!f.column && !!f.segment && (!decompose || (!!f.quantity_column && f.quantity_column !== f.column));
  const datesOk = dates.every((d) => DATE.test(d)) && dates[0] <= dates[1] && dates[1] < dates[2] && dates[2] <= dates[3];
  const ready =
    additive &&
    valid(left) &&
    (mode === "period" ? !!dateColumn && datesOk : otherViews?.state === "ready" && valid(right) && right.dimensions.length === left.dimensions.length);
  const picked = (f: Fields) => ({
    column: f.column,
    segment: f.segment,
    ...(decompose ? { quantity_column: f.quantity_column } : {}),
    ...(f.dimensions.length ? { dimensions: f.dimensions } : {}),
  });

  function create() {
    if (!views || !ready) return;
    const period = mode === "period";
    const chosen = period ? views : otherViews!;
    const method = {
      kind: "contribution",
      mode,
      additive_rows_confirmed: true,
      decompose,
      baseline: { ...picked(left), ...(period ? { date_column: dateColumn, start: dates[0], end: dates[1] } : {}) },
      comparison: {
        ...picked(period ? left : right),
        dataset_id: period ? source.datasetId : datasetId,
        upload_id: period ? source.upload.id : uploadId,
        revision_id: chosen.revision_id,
        understanding_id: chosen.understanding_id,
        ...(period ? { date_column: dateColumn, start: dates[2], end: dates[3] } : {}),
      },
    };
    const question = `What contributed to the change in ${left.column} by ${left.segment}?`;
    work("Calculating every category's contribution…", async () => {
      const next = await api<Result>(`${root}/studies`, {
        body: { name: (name || question).slice(0, 100), question, method, revision_id: views.revision_id, understanding_id: views.understanding_id },
      });
      setResult(next);
      setMessage("Saved privately with its original evidence.");
      await loadStudies().catch(() => setError("Your comparison was saved. Pull the saved list again later; it does not need to run again."));
    });
  }

  const saved = studies.filter((st) => st.versions.some((v) => v.method?.kind === "contribution"));

  return (
    <Screen kicker="Drivers" title="Explain a change" onBack={nav.back}>
      <P muted>Compare recorded totals and see which categories contributed. This is accounting attribution — it never proves a cause.</P>
      <ErrorText text={error} />
      <Notice text={message} tone="success" />
      {!views ? (
        error ? null : <Loading label="Reading this file's fields…" />
      ) : views.state !== "ready" ? (
        <Card>
          <P>Confirm what each column means and give every measure a fixed unit first.</P>
          <P muted>Open the file's questions from Analytics to review meanings.</P>
        </Card>
      ) : (
        <Disclosure title="Set up a comparison" initiallyOpen={!result}>
          <Choice label="Compare" options={[["period", "Two date ranges"], ["dataset", "Two snapshots"]] as const} value={mode} onChange={(v) => { setMode(v); setError(""); }} />
          <Toggle label="Also separate volume, product mix and revenue per unit" value={decompose} onChange={setDecompose} />
          {decompose ? <P muted>Needs currency revenue, positive quantities and the same quantity unit on both sides. Revenue per unit is observed, not a proven price effect.</P> : null}
          <FieldChoices title="Baseline" views={views} fields={left} setFields={setLeft} decompose={decompose} />
          {mode === "period" ? (
            <>
              <Text style={s.label}>Date windows</Text>
              {views.date_columns?.length ? (
                <Pick label="Date field" options={views.date_columns} value={dateColumn} onChange={setDateColumn} />
              ) : (
                <P muted>This file has no date field. Choose two snapshots instead.</P>
              )}
              <Field
                label="Quick month (YYYY-MM)"
                value={month}
                onChangeText={(v) => {
                  setMonth(v);
                  const w = monthWindows(v, against);
                  if (w) setDates(w);
                }}
                autoCapitalize="none"
                maxLength={7}
              />
              <Choice
                label="Compare that month with"
                options={[["previous", "Month before"], ["year", "Last year"]] as const}
                value={against}
                onChange={(v) => {
                  setAgainst(v);
                  const w = monthWindows(month, v);
                  if (w) setDates(w);
                }}
              />
              {["Baseline start", "Baseline end", "Comparison start", "Comparison end"].map((label, i) => (
                <Field
                  key={label}
                  label={`${label} (YYYY-MM-DD)`}
                  value={dates[i]}
                  onChangeText={(v) => setDates(dates.map((d, j) => (j === i ? v : d)))}
                  autoCapitalize="none"
                  maxLength={10}
                />
              ))}
              <P muted>The comparison must start after the baseline ends. Dates include both ends; absent periods are not filled.</P>
            </>
          ) : (
            <>
              <Pick
                label="Comparison file"
                options={datasets.map((d) => d.name)}
                value={datasets.find((d) => d.id === datasetId)?.name ?? ""}
                onChange={(n) => {
                  setDatasetId(datasets.find((d) => d.name === n)?.id ?? "");
                  setUploads([]);
                  setUploadId("");
                  setOtherViews(null);
                  setRight(blank());
                }}
              />
              {uploads.length ? (
                <View style={{ gap: space(1) }}>
                  <Text style={s.label}>Comparison snapshot</Text>
                  {uploads.map((u) => (
                    <Toggle
                      key={u.id}
                      label={`${u.filename} · ${when(u.created_at)}`}
                      value={uploadId === u.id}
                      onChange={() => {
                        setUploadId(u.id);
                        setOtherViews(null);
                        setRight(blank());
                      }}
                    />
                  ))}
                </View>
              ) : null}
              {otherViews?.state === "ready" ? <FieldChoices title="Comparison" views={otherViews} fields={right} setFields={setRight} decompose={decompose} /> : null}
              {otherViews && otherViews.state !== "ready" ? <P muted>Confirm the meaning of this snapshot before comparing it.</P> : null}
              {right.dimensions.length !== left.dimensions.length ? <P muted>Choose the same number of “also rank by” fields on both sides.</P> : null}
            </>
          )}
          <Field label="Name (optional)" value={name} onChangeText={setName} maxLength={100} />
          <Toggle label="These amounts can be added across rows, and each side represents its intended population without duplicate totals." value={additive} onChange={setAdditive} />
          <P muted>Up to 10,000 matching records per side and 128 categories. Confirmed required filters and current permissions apply.</P>
          <Button label="Calculate and save" onPress={create} busy={!!pending} disabled={!ready} />
        </Disclosure>
      )}
      {pending ? <Loading label={pending} /> : null}
      {result ? <ContributionResult key={result.version.id} value={result} workspacePath={workspacePath} /> : null}
      <H>Saved change explanations</H>
      {views && !saved.length ? <Empty title="None saved yet." text="Your saved comparisons appear here." /> : null}
      {saved.map((st) => {
        const latest = [...st.versions].reverse().find((v) => v.method?.kind === "contribution");
        return latest ? (
          <ListItem
            key={st.id}
            title={st.name}
            hint={`Version ${latest.number} · ${st.shared ? "Workspace" : "Private"}`}
            meta={when(latest.created_at)}
            onPress={() => work("Opening the saved comparison…", async () => setResult(await api<Result>(`${workspacePath}/study-versions/${latest.id}`)))}
          />
        ) : null;
      })}
    </Screen>
  );
}
