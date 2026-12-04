/* Use case: Refresh & alerts for one data file on the phone, matching the website's refresh panel.
What it does: Sets up the staged refresh source, stages a new file in resumable chunks with progress and cancel, reviews/activates/rejects candidates, creates monitors, lists proactive observations with their evidence and manages the user's private KPI alerts and alert inbox. */

import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { api, newRequestId, rootOf, Source } from "../api";
import { formatBytes as size } from "../upload-values";
import { stageRefreshFile } from "../uploads";
import { useNav } from "../nav";
import { color, font, space } from "../theme";
import {
  Button,
  Choice,
  Disclosure,
  Empty,
  Field,
  H,
  Line,
  ListItem,
  Loading,
  Notice,
  P,
  Pick,
  Receipt,
  Screen,
  Stamp,
  Table,
  Toggle,
  exact,
  s,
  when,
  why,
} from "../ui";

type Column = { name: string; role: string; unit: string; currency: string; meaning: string };
type Definition = { grain: string; columns: Column[]; relationships: object[] } & Record<string, unknown>;
type Meaning = { state: string; revision_id: string; definition: Definition; column_types: Record<string, string>; history: { id: string }[] };
type Feed = {
  id: string;
  version: number;
  source: { upload_id: string; as_of: string; coverage_start: string | null; coverage_end: string | null };
  interval_hours: number;
  freshness_hours: number;
  enabled: boolean;
  next_due: string;
  state: string;
};
type Candidate = {
  id: string;
  status: string;
  created_at: string;
  details: { mode: string; failure_code?: string; schema_changed?: boolean; relationships_invalidated?: boolean; definition?: Definition; output_upload_id?: string };
};
type Overview = { feed: Feed | null; candidates: Candidate[]; can_edit: boolean; stale?: boolean; definition_state?: string };
type Rule = { id: string; operator: string; threshold: string; cooldown_minutes: number; enabled: boolean };
type Delivery = { id: string; observation_id: string; status: string; read_at: string | null; created_at: string };
type MonitorRow = {
  monitor: { id: string; name: string; enabled: boolean; relevance: number };
  observations: { id: string; status: string; source_version: number }[];
  rules: Rule[];
  deliveries: Delivery[];
};
type Finding = {
  value: string | null;
  delta: string | null;
  sample_count: number;
  present_count: number;
  missing_count: number;
  limitations: string[];
  drivers: { segment: unknown[]; delta: string }[];
};
type Observation = {
  observation: {
    id: string;
    status: string;
    source_version: number;
    source: { as_of: string };
    evidence: { unit?: string; periods?: { start: string; end: string }[]; failure_code?: string };
  };
  monitor: { name: string; relevance: number };
  finding: Finding | null;
};

const human = (value: string) => value.replace(/_/g, " ");
const GRAINS = ["record", "order", "order_item", "customer", "inventory_snapshot", "survey_response", "other"];
const ROLES = ["metric", "dimension", "identifier", "ordinal", "ignored"];
const OPERATORS = [["gt", "Above"], ["gte", "At least"], ["lt", "Below"], ["lte", "At most"]] as const;
const localNow = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export function RefreshScreen({ source }: { source: Source }) {
  const nav = useNav();
  const root = rootOf(source);
  const dataPath = `/workspaces/${source.workspaceId}/datasets/${source.datasetId}`;
  const workspacePath = `/workspaces/${source.workspaceId}`;
  const [overview, setOverview] = useState<Overview | null>(null);
  const [meaning, setMeaning] = useState<Meaning | null>(null);
  const [monitors, setMonitors] = useState<MonitorRow[]>([]);
  const [findings, setFindings] = useState<Observation[]>([]);
  const [opened, setOpened] = useState<Observation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [asOf, setAsOf] = useState(localNow);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [hours, setHours] = useState("24");
  const [freshness, setFreshness] = useState("48");
  const [enabled, setEnabled] = useState(false);
  const [mode, setMode] = useState<"replace" | "append" | "merge">("replace");
  const [keys, setKeys] = useState("");
  const [duplicates, setDuplicates] = useState("keep_all");
  const [review, setReview] = useState<{ candidate: Candidate; definition: Definition } | null>(null);
  const [name, setName] = useState("");
  const [metric, setMetric] = useState("");
  const [aggregation, setAggregation] = useState("sum");
  const [segment, setSegment] = useState("");
  const [dateColumn, setDateColumn] = useState("");
  const [relevance, setRelevance] = useState("3");
  const [filterColumn, setFilterColumn] = useState("");
  const [filterOperator, setFilterOperator] = useState("eq");
  const [filterValue, setFilterValue] = useState("");
  const [alertMonitor, setAlertMonitor] = useState("");
  const [operator, setOperator] = useState<(typeof OPERATORS)[number][0]>("gt");
  const [threshold, setThreshold] = useState("");
  const [cooldown, setCooldown] = useState("60");
  const [sending, setSending] = useState("");
  const stopper = useRef<AbortController | null>(null);

  async function reload() {
    const [o, m, f] = await Promise.all([
      api<Overview>(`${dataPath}/refresh`),
      api<{ monitors: MonitorRow[] }>(`${dataPath}/monitors`),
      api<Observation[]>(`${dataPath}/observations`),
    ]);
    setOverview(o);
    setMonitors(m.monitors);
    setFindings(f);
    return o;
  }

  useEffect(() => {
    let live = true;
    Promise.all([reload(), api<Meaning>(`${root}/understanding`)])
      .then(([o, m]) => {
        if (!live) return;
        setMeaning(m);
        if (o.feed) {
          setHours(String(o.feed.interval_hours));
          setFreshness(String(o.feed.freshness_hours));
          setEnabled(o.feed.enabled);
        }
      })
      .catch((cause) => live && setError(why(cause, "Could not load refresh status.")));
    return () => {
      live = false;
    };
  }, [root]);

  async function act(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await task();
    } catch (cause) {
      setError(why(cause, "The action could not be completed."));
    } finally {
      setBusy(false);
    }
  }

  function dates() {
    const parsed = new Date(asOf);
    if (Number.isNaN(parsed.getTime())) throw new Error("Write the source time as YYYY-MM-DDTHH:MM.");
    return { as_of: parsed.toISOString(), coverage_start: start.trim() || null, coverage_end: end.trim() || null };
  }

  const columns = meaning?.definition.columns ?? [];
  const feed = overview?.feed;
  const editable = !!overview?.can_edit;
  const confirmed = meaning?.state === "confirmed";
  const open = (id: string) => act(async () => setOpened(await api<Observation>(`${workspacePath}/observations/${id}`)));

  const saveSettings = () =>
    act(async () => {
      if (!meaning) return;
      await api(`${dataPath}/refresh`, {
        method: "PUT",
        body: {
          upload_id: source.upload.id,
          revision_id: meaning.revision_id,
          understanding_id: meaning.history[meaning.history.length - 1]?.id,
          expected_version: feed?.version ?? 0,
          interval_hours: Number(hours),
          freshness_hours: Number(freshness),
          enabled,
          ...dates(),
        },
      });
      await reload();
      setMessage("Refresh settings saved. The selected source is the baseline.");
    });

  const stage = () =>
    act(async () => {
      if (!feed) return;
      const options = {
        request_id: newRequestId(),
        expected_version: feed.version,
        mode,
        keys: mode === "replace" ? [] : keys.split(",").map((k) => k.trim()).filter(Boolean),
        duplicates: mode === "replace" ? "keep_all" : duplicates,
        ...dates(),
      };
      const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
      if (picked.canceled || !picked.assets?.length) return;
      const asset = picked.assets[0];
      const file = {
        workspaceId: source.workspaceId,
        uri: asset.uri,
        name: asset.name,
        size: asset.size ?? new File(asset.uri).size ?? 0,
        contentType: asset.mimeType ?? "application/octet-stream",
      };
      const controller = new AbortController();
      stopper.current = controller;
      let c: Candidate;
      try {
        c = await stageRefreshFile<Candidate>(file, dataPath, source.datasetId, options, (received, total, phase) => setSending(phase === "processing" ? "Validating the staged file…" : `Uploading ${size(received)} of ${size(total)}`), controller.signal);
      } finally {
        stopper.current = null;
        setSending("");
      }
      await reload();
      setMessage(
        `File ${human(c.status)}. ${c.status === "failed" ? "The active data has not changed." : "Activate when ready, or let the schedule process a validated candidate."}`,
      );
    });

  const activate = (c: Candidate) =>
    act(async () => {
      const result = await api<Candidate>(`${workspacePath}/refresh-candidates/${c.id}/activate`, { method: "POST" });
      if (result.status === "activated" && result.details.output_upload_id) {
        await api(`${dataPath}/observations/process`, { method: "POST" });
        await reload();
        setMessage("New snapshot is active. Open the file again from the file picker to analyse it.");
      } else {
        await reload();
        setMessage(`Candidate ${human(result.status)}. Stage again against the current source.`);
      }
    });

  const reject = (c: Candidate) =>
    act(async () => {
      await api(`${workspacePath}/refresh-candidates/${c.id}/review`, { body: { reject: true } });
      await reload();
    });

  const approveReview = () =>
    act(async () => {
      if (!review) return;
      await api(`${workspacePath}/refresh-candidates/${review.candidate.id}/review`, { body: { definition: review.definition } });
      setReview(null);
      await reload();
      setMessage("Candidate reviewed. It can now be activated.");
    });

  const createMonitor = () =>
    act(async () => {
      if (!metric) throw new Error("Choose a measure to watch.");
      await api(`${dataPath}/monitors`, {
        body: {
          name: name.trim() || `${aggregation} ${metric}`,
          method: {
            kind: "metric",
            column: metric,
            aggregation,
            filters: filterColumn ? [{ column: filterColumn, operator: filterOperator, value: filterValue }] : [],
          },
          date_column: dateColumn || null,
          segment: segment || null,
          relevance: Number(relevance),
        },
      });
      await api(`${dataPath}/observations/process`, { method: "POST" });
      await reload();
      setMessage("Monitor created with replayable baseline evidence.");
    });

  const subscribe = () =>
    act(async () => {
      if (!alertMonitor) throw new Error("Choose a monitor for the alert.");
      await api(`${workspacePath}/monitors/${alertMonitor}/alerts`, {
        body: { operator, threshold: threshold.trim(), cooldown_minutes: Number(cooldown) },
      });
      await reload();
      setMessage("Private alert subscribed. It applies to future observations.");
    });

  const setColumn = (i: number, patch: Partial<Column>) =>
    review &&
    setReview({
      ...review,
      definition: { ...review.definition, columns: review.definition.columns.map((v, j) => (j === i ? { ...v, ...patch } : v)) },
    });

  if (!overview || !meaning)
    return (
      <Screen kicker="Watch what changes" title="Refresh & alerts" onBack={nav.back}>
        {error ? <Notice tone="error" text={error} /> : <Loading label="Loading refresh status…" />}
      </Screen>
    );

  return (
    <Screen kicker="Watch what changes" title="Refresh & alerts" onBack={nav.back}>
      <P muted>Keep a checked snapshot, follow your key measures and see the evidence behind each change.</P>
      <Text style={s.meta}>1 STAGE A FILE · 2 VALIDATE & REVIEW · 3 ACTIVATE · 4 OBSERVE & NOTIFY</Text>
      <Notice tone="error" text={error} />
      <Notice tone="success" text={message} />

      {feed ? (
        <Receipt title={source.datasetName} kicker="Refresh source" stamp={overview.stale ? "Stale" : "Fresh"} stampTone={overview.stale ? "danger" : "field"}>
          <Line label="Version" value={String(feed.version)} />
          <Line label="Source as of" value={when(feed.source.as_of)} />
          <Line label="Meaning" value={human(overview.definition_state ?? "")} />
          <Line label="Ingestion" value={human(feed.state)} />
          {feed.enabled ? <Line label="Next staged-file check" value={when(feed.next_due)} /> : null}
        </Receipt>
      ) : null}

      {!confirmed ? (
        <Notice text="Refresh and monitoring need an agreed row meaning and units. Answer the file questions first; existing observations stay as historical evidence." />
      ) : null}

      {editable ? (
        <Disclosure title={feed ? "Review refresh settings" : "Set up a refresh source"} initiallyOpen={!feed}>
          <P muted>
            This file becomes the baseline. A schedule processes files staged here; it cannot read your phone automatically. Saving creates a new source version.
          </P>
          <Field label="Source data is current as of" value={asOf} onChangeText={setAsOf} autoCapitalize="none" help="Local time, YYYY-MM-DDTHH:MM" />
          <Field label="Complete coverage starts (optional)" value={start} onChangeText={setStart} placeholder="YYYY-MM-DD" autoCapitalize="none" />
          <Field label="Complete coverage ends (optional)" value={end} onChangeText={setEnd} placeholder="YYYY-MM-DD" autoCapitalize="none" />
          <Field label="Check staged files every (hours)" value={hours} onChangeText={setHours} keyboardType="number-pad" maxLength={4} />
          <Field label="Consider stale after (hours)" value={freshness} onChangeText={setFreshness} keyboardType="number-pad" maxLength={4} />
          <Toggle label="Enable scheduled activation" value={enabled} onChange={setEnabled} />
          <P muted>
            Only declare complete date coverage if every intended record for those dates is included. Monthly observations compare the last two complete calendar months before the source date.
          </P>
          <Button label="Save refresh settings" onPress={saveSettings} busy={busy} disabled={!confirmed} />
        </Disclosure>
      ) : null}

      {feed && editable ? (
        <Disclosure title="Stage the next file">
          <P muted>The source time and coverage above apply to this candidate. Previous snapshots and original files are kept.</P>
          <Choice
            label="Update behaviour"
            value={mode}
            onChange={(next) => {
              setMode(next);
              if (next === "merge") setDuplicates("ignore_exact");
            }}
            options={[
              ["replace", "Replace"],
              ["append", "Append"],
              ["merge", "Merge by key"],
            ]}
          />
          {mode !== "replace" ? (
            <>
              <Field label="Key columns, separated by commas" value={keys} onChangeText={setKeys} placeholder="order_id" autoCapitalize="none" />
              <Pick
                label="Duplicate handling"
                value={duplicates}
                onChange={setDuplicates}
                options={[...(mode === "append" ? ["keep_all"] : []), "reject", "ignore_exact"]}
              />
            </>
          ) : null}
          <Button label="Choose a CSV or XLSX file and validate" onPress={stage} busy={busy} disabled={overview.definition_state !== "confirmed"} />
          {sending ? (
            <>
              <P muted>{sending}</P>
              <Button kind="ghost" label="Cancel upload" onPress={() => stopper.current?.abort()} />
            </>
          ) : null}
        </Disclosure>
      ) : null}

      {overview.candidates.length ? (
        <>
          <H>Refresh history</H>
          {overview.candidates.map((c) => (
            <View key={c.id} style={{ gap: space(2), paddingBottom: space(3), borderBottomWidth: 1, borderBottomColor: color.border }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space(2) }}>
                <View style={{ flex: 1 }}>
                  <Text style={s.listTitle}>{when(c.created_at)}</Text>
                  <Text style={s.meta}>
                    {c.details.mode.toUpperCase()}
                    {c.details.failure_code ? ` · ${human(c.details.failure_code).toUpperCase()}` : ""}
                    {c.details.schema_changed ? " · SCHEMA CHANGED" : ""}
                  </Text>
                </View>
                <Stamp label={human(c.status)} tone={c.status === "failed" ? "danger" : c.status === "activated" ? "field" : "saffron"} />
              </View>
              {editable ? (
                <View style={s.row}>
                  {c.status === "queued" ? <Button label="Activate snapshot" onPress={() => activate(c)} disabled={busy} /> : null}
                  {c.status === "needs_review" && c.details.definition ? (
                    <Button
                      kind="secondary"
                      label="Review changed meaning"
                      onPress={() => setReview({ candidate: c, definition: JSON.parse(JSON.stringify(c.details.definition)) })}
                      disabled={busy}
                    />
                  ) : null}
                  {["queued", "needs_review"].includes(c.status) ? <Button kind="ghost" label="Reject" onPress={() => reject(c)} disabled={busy} /> : null}
                </View>
              ) : null}
            </View>
          ))}
        </>
      ) : null}

      {review ? (
        <Receipt title="Review the candidate meaning" stamp="Needs review" stampTone="saffron">
          <P muted>The new snapshot needs your confirmation. Its definitions become current only when you activate it.</P>
          {review.candidate.details.relationships_invalidated ? (
            <Notice text="Existing relationships are invalidated. Reconfirm them after activation." />
          ) : null}
          <Pick
            label="Each row represents"
            value={review.definition.grain}
            options={GRAINS}
            onChange={(grain) => setReview({ ...review, definition: { ...review.definition, grain } })}
          />
          {review.definition.columns.map((c, i) => (
            <View key={c.name} style={{ gap: space(2), marginTop: space(3) }}>
              <Text style={{ fontFamily: font.mono, fontWeight: "700", color: color.text }}>{c.name}</Text>
              <Pick label={`Role for ${c.name}`} value={c.role} options={ROLES} onChange={(role) => setColumn(i, { role })} />
              <Field label={`Unit for ${c.name}`} value={c.unit} onChangeText={(unit) => setColumn(i, { unit })} autoCapitalize="none" />
              <Field
                label={`Currency for ${c.name}`}
                value={c.currency}
                maxLength={3}
                autoCapitalize="characters"
                onChangeText={(currency) => setColumn(i, { currency: currency.toUpperCase() })}
              />
            </View>
          ))}
          <Button label="Approve candidate meaning" onPress={approveReview} busy={busy} />
          <Button kind="ghost" label="Close review" onPress={() => setReview(null)} />
        </Receipt>
      ) : null}

      {feed && editable ? (
        <Disclosure title="Add a measure to watch">
          <P muted>Up to six active monitors, visible to current workspace members. Your private goals are not shared.</P>
          <Field label="Monitor name" value={name} onChangeText={setName} maxLength={100} />
          <Pick label="Measure" value={metric} options={columns.filter((c) => c.role === "metric").map((c) => c.name)} onChange={setMetric} />
          <Pick
            label="Calculation"
            value={aggregation}
            options={["sum", "avg", "count", "min", "max"]}
            onChange={(next) => {
              setAggregation(next);
              if (next !== "sum") setSegment("");
            }}
          />
          <Pick
            label="Compare with"
            value={dateColumn || "Previous snapshot"}
            options={["Previous snapshot", ...columns.filter((c) => meaning.column_types[c.name] === "date" && c.role === "dimension").map((c) => c.name)]}
            onChange={(next) => setDateColumn(next === "Previous snapshot" ? "" : next)}
          />
          {dateColumn ? <P muted>Complete months by {dateColumn}.</P> : null}
          {aggregation === "sum" ? (
            <Pick
              label="Driver segment"
              value={segment || "No breakdown"}
              options={["No breakdown", ...columns.filter((c) => ["dimension", "ordinal"].includes(c.role)).map((c) => c.name)]}
              onChange={(next) => setSegment(next === "No breakdown" ? "" : next)}
            />
          ) : null}
          <Pick label="Relevance (1–5)" value={relevance} options={["1", "2", "3", "4", "5"]} onChange={setRelevance} />
          <Pick
            label="Optional filter"
            value={filterColumn || "All records"}
            options={["All records", ...columns.map((c) => c.name)]}
            onChange={(next) => setFilterColumn(next === "All records" ? "" : next)}
          />
          {filterColumn ? (
            <>
              <Pick label="Filter comparison" value={filterOperator} options={["eq", "ne", "gt", "gte", "lt", "lte"]} onChange={setFilterOperator} />
              <Field label="Filter value" value={filterValue} onChangeText={setFilterValue} />
            </>
          ) : null}
          <Button label="Create monitor" onPress={createMonitor} busy={busy} disabled={!confirmed || !metric || (!!filterColumn && !filterValue.trim())} />
        </Disclosure>
      ) : null}

      {feed ? (
        <>
          <H>Proactive observations</H>
          <P muted>Ranked by declared relevance, relative change, then profile quality. These are descriptive findings, not anomaly or causal claims.</P>
          {editable ? (
            <Button
              kind="secondary"
              label="Process pending observations"
              disabled={busy}
              onPress={() =>
                act(async () => {
                  await api(`${dataPath}/observations/process`, { method: "POST" });
                  await reload();
                })
              }
            />
          ) : null}
          {!findings.length ? <Empty title="Nothing observed yet" text="Add a monitor to build the first observation." /> : null}
          {findings.map((o) => (
            <Receipt
              key={o.observation.id}
              title={o.monitor.name}
              kicker={`Relevance ${o.monitor.relevance} · source v${o.observation.source_version}`}
              stamp={o.finding ? "Exact" : human(o.observation.status)}
              stampTone={o.finding ? "field" : "muted"}
            >
              {o.finding ? (
                <>
                  <Line label="Value" value={`${exact(o.finding.value ?? "No value")}${o.observation.evidence.unit ? ` ${o.observation.evidence.unit}` : ""}`} strong />
                  <Line label="Change" value={o.finding.delta ?? "No comparable baseline"} />
                  <Line label="Records" value={`${o.finding.sample_count} · ${o.finding.present_count} present · ${o.finding.missing_count} missing`} />
                  {(o.observation.evidence.periods ?? []).map((p) => (
                    <P key={p.start} muted>
                      {p.start} to {p.end} (end excluded)
                    </P>
                  ))}
                  {o.finding.limitations.map((l) => (
                    <P key={l} muted>
                      {human(l)}
                    </P>
                  ))}
                  {o.finding.drivers.length ? (
                    <Table
                      columns={["Segment", "Contribution"]}
                      rows={o.finding.drivers.map((d) => [d.segment.map(String).join(" / ") || "Missing category", d.delta])}
                    />
                  ) : null}
                  <Button kind="ghost" label="Open observation evidence" onPress={() => open(o.observation.id)} disabled={busy} />
                </>
              ) : (
                <P muted>{human(o.observation.evidence.failure_code || "Waiting for the worker")}</P>
              )}
            </Receipt>
          ))}
        </>
      ) : null}

      {opened ? (
        <Receipt title={`Evidence · ${opened.monitor.name}`} stamp="Replayed">
          <P muted>Source as of {when(opened.observation.source.as_of)}. Each receipt was replayed against its retained source and original meaning.</P>
          <Text selectable style={{ fontFamily: font.mono, fontSize: 11, color: color.text }}>
            {JSON.stringify(opened, null, 2)}
          </Text>
          <Button kind="ghost" label="Close evidence" onPress={() => setOpened(null)} />
        </Receipt>
      ) : null}

      {monitors.length ? (
        <>
          <H>My KPI alerts</H>
          <P muted>
            Alerts appear only in your in-app inbox. New source versions are checked once; a breached threshold can notify again after its cooldown. Stale or incomplete evidence blocks delivery.
          </P>
          <Disclosure title="Subscribe to an alert">
            <Pick
              label="Monitor"
              value={monitors.find((m) => m.monitor.id === alertMonitor)?.monitor.name ?? ""}
              options={monitors.filter((m) => m.monitor.enabled).map((m) => m.monitor.name)}
              onChange={(label) => setAlertMonitor(monitors.find((m) => m.monitor.name === label)?.monitor.id ?? "")}
            />
            <Choice label="Threshold comparison" value={operator} onChange={setOperator} options={OPERATORS} />
            <Field label="Threshold" value={threshold} onChangeText={setThreshold} keyboardType="decimal-pad" maxLength={100} />
            <Field label="Cooldown (minutes)" value={cooldown} onChangeText={setCooldown} keyboardType="number-pad" maxLength={5} />
            <Button label="Subscribe to alert" onPress={subscribe} busy={busy} disabled={!alertMonitor || !threshold.trim()} />
          </Disclosure>
          {monitors.map((m) => (
            <Receipt key={m.monitor.id} title={m.monitor.name} stamp={m.monitor.enabled ? "Active" : "Disabled"} stampTone={m.monitor.enabled ? "field" : "muted"}>
              {m.rules
                .filter((r) => r.enabled)
                .map((r) => (
                  <ListItem
                    key={r.id}
                    title={`${OPERATORS.find(([k]) => k === r.operator)?.[1] ?? human(r.operator)} ${exact(r.threshold)}`}
                    meta={`${r.cooldown_minutes} MINUTE COOLDOWN`}
                    right={
                      <Button
                        kind="ghost"
                        label="Unsubscribe"
                        disabled={busy}
                        onPress={() =>
                          act(async () => {
                            await api(`${workspacePath}/alerts/${r.id}`, { method: "DELETE" });
                            await reload();
                          })
                        }
                      />
                    }
                  />
                ))}
              {m.deliveries.map((d) => (
                <View key={d.id} style={{ gap: space(1), paddingVertical: space(2), borderBottomWidth: 1, borderBottomColor: color.border }}>
                  <Text style={s.p}>
                    {when(d.created_at)} · <Text style={{ fontWeight: "700" }}>{human(d.status)}</Text>
                    {d.read_at ? " · Read" : ""}
                  </Text>
                  <View style={s.row}>
                    <Button kind="ghost" label="View alert evidence" onPress={() => open(d.observation_id)} disabled={busy} />
                    {d.status === "delivered" && !d.read_at ? (
                      <Button
                        kind="ghost"
                        label="Mark read"
                        disabled={busy}
                        onPress={() =>
                          act(async () => {
                            await api(`${workspacePath}/alert-events/${d.id}/read`, { method: "POST" });
                            await reload();
                          })
                        }
                      />
                    ) : null}
                  </View>
                </View>
              ))}
              {m.observations.length ? (
                <Disclosure title="Observation history">
                  {m.observations.map((o) => (
                    <ListItem key={o.id} title={`Version ${o.source_version} · ${human(o.status)}`} onPress={() => open(o.id)} />
                  ))}
                </Disclosure>
              ) : null}
              {editable && m.monitor.enabled ? (
                <Button
                  kind="danger"
                  label="Disable monitor"
                  disabled={busy}
                  onPress={() =>
                    act(async () => {
                      await api(`${workspacePath}/monitors/${m.monitor.id}`, { method: "DELETE" });
                      await reload();
                    })
                  }
                />
              ) : null}
            </Receipt>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
