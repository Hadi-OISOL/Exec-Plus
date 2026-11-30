/* Use case: The phone app's dashboard builder for one data file (the website's Charts & dashboard controls).
What it does: Loads the verified dashboard with a chosen template and filter, drills a category into its source rows, saves the configuration or a figure, downloads the dashboard and rebuilds the automatic dashboard. */

import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { API, MIME, SITE, api, loadToken, rootOf, Source } from "../api";
import { useNav } from "../nav";
import { space } from "../theme";
import { Bars, Button, Chip, Disclosure, Empty, Field, Figure, H, Kicker, Loading, Notice, P, Pick, Receipt, Screen, Table, Trend, exact, s, why } from "../ui";
import { SaveControl } from "./Saved";

type Filter = { column: string; operator: string; value: string | boolean };
type Lineage = { query_id: string; metric: string; aggregation: string; dataset_name: string; records_analyzed: number };
type QueryBody = { columns: string[]; rows: unknown[][]; records_analyzed: number; matched_records: number | null; lineage: Lineage };
type Card = QueryBody & { metric: string; kpi?: { id: string; name: string; description: string; unit: string; explanation: string } };
type Breakdown = QueryBody & { dimension: string };
type Dashboard = { cards: Card[]; trend: Breakdown | null; breakdown: Breakdown | null };

const words = (name: string) => name.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const relabel = (b: Breakdown) => b.columns.map((c, i) => (c === "__value" && i === b.columns.length - 1 ? words(b.lineage.metric) : c));

async function postDownload(path: string, body: object, filename: string, mimeType: string) {
  const token = await loadToken();
  if (!token) throw new Error("Please sign in again.");
  const response = await fetch(API + path, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Origin: SITE, Accept: mimeType, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const parsed = await response.json().catch(() => null);
    throw new Error(parsed?.error?.message ?? (typeof parsed?.detail === "string" ? parsed.detail : `Download failed (${response.status}).`));
  }
  const file = new File(Paths.cache, filename.replace(/[^\w.-]+/g, "-"));
  file.create({ overwrite: true });
  await file.write(new Uint8Array(await response.arrayBuffer()));
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this device.");
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: filename });
}

function DashboardExport({ dashboard, workspacePath }: { dashboard: Dashboard; workspacePath: string }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const query_ids = [...dashboard.cards, ...[dashboard.trend, dashboard.breakdown].filter((v): v is Breakdown => v !== null)].map((v) => v.lineage.query_id);
  if (!query_ids.length) return null;
  const formats = [
    ["pdf", "PDF report", MIME.pdf, "pdf"],
    ["xlsx", "Excel", MIME.xlsx, "xlsx"],
    ["csv", "CSV + evidence", MIME.zip, "zip"],
  ] as const;
  return (
    <View style={{ gap: space(2) }}>
      <Kicker>Download this dashboard</Kicker>
      <View style={s.row}>
        {formats.map(([format, label, mime, extension]) => (
          <Chip
            key={format}
            label={busy === format ? "Preparing…" : label}
            disabled={!!busy}
            onPress={async () => {
              setBusy(format);
              setError("");
              try {
                await postDownload(`${workspacePath}/exports/dashboard`, { name: "Current dashboard", query_ids: query_ids.slice(0, 12), format, chart: 0 }, `dashboard.${extension}`, mime);
              } catch (cause) {
                setError(why(cause, "Download failed. Try again."));
              } finally {
                setBusy("");
              }
            }}
          />
        ))}
      </View>
      <Notice text={error} tone="error" />
    </View>
  );
}

function BreakdownView({ breakdown, root, filters }: { breakdown: Breakdown; root: string; filters: Filter[] }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [rows, setRows] = useState<QueryBody | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const chart = breakdown.rows.every((r) => Number.isFinite(Number(r[r.length - 1])));

  async function drill(value: unknown) {
    if (value === null) return;
    const key = String(value);
    if (key === selected) {
      setSelected(null);
      setRows(null);
      return;
    }
    setSelected(key);
    setRows(null);
    setError("");
    setBusy(true);
    try {
      setRows(await api<QueryBody>(`${root}/rows`, { body: { filters: [...filters, { column: breakdown.dimension, operator: "eq", value }], limit: 20 } }));
    } catch (cause) {
      setError(why(cause, "Could not load matching rows."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Receipt kicker="Breakdown" title={`${words(breakdown.lineage.metric)} by ${words(breakdown.dimension)}`} stamp="Double-checked" footer={`${exact(breakdown.records_analyzed)} records analyzed`}>
      {chart ? <Bars rows={breakdown.rows.map((r) => ({ label: String(r[0]), value: r[r.length - 1] }))} /> : null}
      <Table columns={relabel(breakdown)} rows={breakdown.rows} />
      <Text style={[s.label, { marginTop: space(3) }]}>Tap a category to see its source records</Text>
      <View style={s.row}>
        {breakdown.rows.slice(0, 30).map((r, i) => (
          <Chip key={`${String(r[0])}-${i}`} label={exact(r[0])} active={selected === String(r[0])} disabled={busy} onPress={() => drill(r[0])} />
        ))}
      </View>
      {busy ? <Loading label="Loading matching rows…" /> : null}
      <Notice text={error} tone="error" />
      {rows && selected !== null ? (
        <>
          <Table columns={rows.columns} rows={rows.rows} />
          <Text style={[s.meta, { marginTop: space(2) }]}>
            {rows.rows.length} OF {exact(rows.matched_records ?? rows.records_analyzed)} MATCHING RECORDS SHOWN
          </Text>
        </>
      ) : null}
    </Receipt>
  );
}

export function BuilderScreen({ source }: { source: Source }) {
  const nav = useNav();
  const root = rootOf(source);
  const workspacePath = `/workspaces/${source.workspaceId}`;
  const [columns, setColumns] = useState<{ name: string; type: string }[]>([]);
  const [templates, setTemplates] = useState<{ id: string; name: string }[]>([]);
  const [template, setTemplate] = useState("");
  const [applied, setApplied] = useState("");
  const [filters, setFilters] = useState<Filter[]>([]);
  const [filterColumn, setFilterColumn] = useState("");
  const [filterValue, setFilterValue] = useState("");
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [busy, setBusy] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    api<{ columns: { name: string; type: string }[] }>(`${root}/schema`).then((v) => setColumns(v.columns)).catch(() => undefined);
    api<{ id: string; name: string }[]>(`${root}/dashboard-templates`).then(setTemplates).catch(() => undefined);
    api<Dashboard>(`${root}/dashboard`, { body: { filters: [] } }).then(setDashboard).catch((e) => setError(why(e, "Could not load the dashboard.")));
  }, [root]);

  async function apply(clear = false) {
    const kind = columns.find((c) => c.name === filterColumn)?.type;
    if (!clear && filterColumn && kind === "boolean" && !["true", "false"].includes(filterValue.trim()))
      return setError("For a yes/no column, enter true or false.");
    if (!clear && filterColumn && !filterValue.trim()) return setError("Enter the value the filter must equal.");
    setBusy(true);
    setError("");
    try {
      const value = kind === "boolean" ? filterValue.trim() === "true" : filterValue;
      const selected: Filter[] = !clear && filterColumn ? [{ column: filterColumn, operator: "eq", value }] : [];
      const chosen = clear ? "" : template;
      setDashboard(await api<Dashboard>(`${root}/dashboard`, { body: { filters: selected, template_id: chosen || null } }));
      setFilters(selected);
      setApplied(chosen);
      if (clear) {
        setFilterColumn("");
        setFilterValue("");
        setTemplate("");
      }
    } catch (cause) {
      setError(why(cause, "Could not load the dashboard."));
    } finally {
      setBusy(false);
    }
  }

  async function rebuild() {
    setRebuilding(true);
    setError("");
    setNote("");
    try {
      const made = await api<{ number: number; tiles?: unknown[] }>(`${root}/auto-dashboard/rebuild`, { method: "POST" });
      setNote(`Automatic dashboard rebuilt as version ${made.number}. Open Analytics › Dashboard to see it.`);
    } catch (cause) {
      setError(why(cause, "Could not rebuild the automatic dashboard."));
    } finally {
      setRebuilding(false);
    }
  }

  const templateName = (id: string) => templates.find((t) => t.id === id)?.name ?? id;

  return (
    <Screen kicker="The numbers, in context" title="Dashboard builder" onBack={nav.back}>
      <P muted>Read the key figures for {source.datasetName}, narrow them with a filter, then open the records behind a category.</P>
      <Disclosure title="Customize view & filters">
        {templates.length ? (
          <Pick
            label="Dashboard template"
            options={["Recommended cards", ...templates.map((t) => t.name)]}
            value={template ? templateName(template) : "Recommended cards"}
            onChange={(name) => setTemplate(templates.find((t) => t.name === name)?.id ?? "")}
          />
        ) : null}
        <Pick label="Filter column" options={["All rows", ...columns.map((c) => c.name)]} value={filterColumn || "All rows"} onChange={(v) => setFilterColumn(v === "All rows" ? "" : v)} />
        {filterColumn ? <Field label={`${filterColumn} equals`} value={filterValue} onChangeText={setFilterValue} maxLength={200} autoCapitalize="none" /> : null}
        <Button label="Apply" onPress={() => apply()} busy={busy} />
        <Button kind="ghost" label="Clear filter and template" onPress={() => apply(true)} disabled={busy} />
        {dashboard ? <SaveControl root={root} kind="dashboard" payload={{ filters, template_id: applied || null }} name="dashboard configuration" /> : null}
      </Disclosure>
      <Text style={s.meta}>
        VIEWING {filters.length ? filters.map((f) => `${f.column} = ${String(f.value)}`).join(", ").toUpperCase() : "ALL SOURCE ROWS"}
        {applied ? ` · ${templateName(applied).toUpperCase()}` : ""}
      </Text>
      <Notice text={error} tone="error" />
      <Notice text={note} tone="success" />
      {!dashboard && !error ? <Loading label="Reading the numbers…" /> : null}
      {busy && dashboard ? <Loading label="Updating calculations…" /> : null}
      {dashboard ? (
        <>
          <DashboardExport dashboard={dashboard} workspacePath={workspacePath} />
          {dashboard.cards.length ? (
            <>
              <H>Key figures</H>
              {dashboard.cards.map((card) => (
                <Receipt key={card.lineage.query_id} kicker={words(card.lineage.aggregation)} title={card.kpi?.name ?? words(card.metric)} stamp="Double-checked" footer={`Verified from ${exact(card.records_analyzed)} records`}>
                  <Figure value={card.rows[0]?.[0] ?? "Missing"} unit={card.kpi?.unit} />
                  <Disclosure title="Evidence & save">
                    <P muted>Source: {card.lineage.dataset_name}</P>
                    {card.kpi ? <P muted>{card.kpi.explanation}</P> : null}
                    <SaveControl root={root} kind="analysis" payload={{ query_id: card.lineage.query_id }} name={`${card.metric} analysis`} />
                  </Disclosure>
                </Receipt>
              ))}
            </>
          ) : (
            <Empty title="No numeric columns to summarize." text="Confirm which columns are measures and give them units first." />
          )}
          {dashboard.trend ? (
            <Receipt kicker="Trend" title={`${words(dashboard.trend.dimension)} trend`} stamp="Double-checked" footer={`${exact(dashboard.trend.records_analyzed)} records analyzed`}>
              <Trend rows={[...dashboard.trend.rows].sort((a, b) => String(a[0]).localeCompare(String(b[0]))).map((r) => ({ label: String(r[0]), value: r[r.length - 1] }))} />
              <Table columns={relabel(dashboard.trend)} rows={[...dashboard.trend.rows].sort((a, b) => String(a[0]).localeCompare(String(b[0])))} />
            </Receipt>
          ) : null}
          {dashboard.breakdown ? <BreakdownView key={dashboard.breakdown.lineage.query_id} breakdown={dashboard.breakdown} root={root} filters={filters} /> : null}
          {!dashboard.trend && !dashboard.breakdown ? <P muted>No date or category column was found for a trend or breakdown view.</P> : null}
        </>
      ) : null}
      <H>Automatic dashboard</H>
      <P muted>Osalytix picks tiles for this file on its own. Rebuild it after you confirm meanings or change your goal.</P>
      <Button kind="secondary" label={rebuilding ? "Rebuilding…" : "Rebuild automatic dashboard"} onPress={rebuild} busy={rebuilding} />
    </Screen>
  );
}
