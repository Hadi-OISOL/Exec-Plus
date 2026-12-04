/* Use case: Bringing data in from outside on the phone: Google Sheets, accounting/database connectors and approved database sources.
What it does: Shows Google Sheets status and imports a sheet by link, connects credential-based platforms, browses, previews and imports a source or SELECT query into a new file, and imports approved database tables into the open file's dataset with retry-safe attempts and disconnect. */

import { useEffect, useState } from "react";
import { Linking, Text, View } from "react-native";
import { api, newRequestId, SITE, Source, Upload } from "../api";
import { useNav } from "../nav";
import { color, font, space } from "../theme";
import {
  Button,
  Card,
  Choice,
  Disclosure,
  Empty,
  Field,
  H,
  Kicker,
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
  why,
} from "../ui";

type FieldSpec = { name: string; label: string; secret: boolean; placeholder: string; required?: boolean; options?: string[] };
type Platform = {
  id: string;
  label: string;
  kind: "oauth" | "credentials" | "unavailable";
  description: string;
  fields: FieldSpec[];
  connected: boolean;
  account: string;
  configured?: boolean;
  queries?: boolean;
};
type Item = { id: string; label: string; container: boolean; rows?: number | null };
type Crumb = { id: string | null; label: string };
type Tab = { id: number; title: string; rows: number; columns: number };
type DbSource = { id: string; version: number; label: string; enabled: boolean; max_rows: number; tables: { schema: string; table: string; columns: string[] }[] };
type ImportRecord = {
  id: string;
  status: "extracting" | "imported" | "staged" | "failed";
  created_at: string;
  upload_id: string | null;
  failure_code: string | null;
  selection: { table: { schema: string; table: string; columns: string[] } };
  snapshot: { row_count: number; extracted_at: string } | null;
};
type ImportRequest = {
  request_id: string;
  source_id: string;
  source_version: number;
  schema_name: string;
  table: string;
  columns: string[];
  mode: "upload" | "refresh";
  expected_feed_version: number | null;
};

const TLS: Record<string, string> = { require: "Required", verify: "Required, verified certificate", off: "Off (trusted private networks only)" };
const FAILURES: Record<string, string> = {
  source_unavailable: "The approved source could not be reached. An operator can check the connection.",
  source_credentials: "The connection needs an operator to check its credentials.",
  source_secret: "The connection needs an operator to check its protected credentials.",
  source_role: "The source account needs an operator to check its read-only permissions.",
  source_table: "An operator must review the approved source table before it can be imported.",
  source_version: "The approved source changed. Refresh sources, then choose a new attempt.",
  source_timeout: "The source took too long to respond. Try a new attempt when it is available.",
  source_rows: "The source is empty or exceeds the approved row limit. No data was imported.",
  source_size: "The complete table exceeds the approved size limit. No partial data was imported.",
  source_schema: "The table's fields or types changed. An operator must review the approved source.",
  source_value: "A source value needs preparation before it can be imported.",
  source_interrupted: "This attempt was closed after an interruption. A new attempt reads the source again.",
};
const sheetId = (text: string) => text.match(/\/spreadsheets\/d\/([\w-]+)/)?.[1] ?? text.trim();

export function SourcesScreen({ source }: { source?: Source }) {
  const nav = useNav();
  const wid = nav.workspaceId;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function act(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (cause) {
      setError(why(cause, "That did not work. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function intoNewFile(title: string, path: (prefix: string) => string, body: object) {
    const dataset = await api<{ id: string; name: string }>(`/workspaces/${wid}/datasets`, { body: { name: title.slice(0, 100) || "My data" } });
    const prefix = `/workspaces/${wid}/datasets/${dataset.id}`;
    const upload = await api<Upload>(path(prefix), { body });
    nav.open({ mode: "analytics", tab: "insights", fresh: true, source: { workspaceId: wid, datasetId: dataset.id, datasetName: dataset.name, upload } });
  }

  return (
    <Screen kicker="Bring data in" title="Connect sources" onBack={nav.back}>
      <P muted>Osalytix only reads a snapshot. You can disconnect at any time; saved files stay in your workspace.</P>
      <Notice tone="error" text={error} />
      <Notice tone="success" text={notice} />
      <Sheets busy={busy} act={act} intoNewFile={intoNewFile} />
      <Connectors busy={busy} act={act} intoNewFile={intoNewFile} setNotice={setNotice} />
      {source ? <DatabaseSources source={source} busy={busy} setBusy={setBusy} setError={setError} setNotice={setNotice} /> : null}
    </Screen>
  );
}

type Shared = {
  busy: boolean;
  act: (task: () => Promise<void>) => Promise<void>;
  intoNewFile: (title: string, path: (prefix: string) => string, body: object) => Promise<void>;
};

function Sheets({ busy, act, intoNewFile }: Shared) {
  const [config, setConfig] = useState<{ enabled: boolean } | null>(null);
  const [status, setStatus] = useState<{ connected: boolean; email: string } | null>(null);
  const [link, setLink] = useState("");
  const [sheet, setSheet] = useState<{ id: string; title: string; tabs: Tab[] } | null>(null);
  const [tab, setTab] = useState<number | null>(null);

  const load = () =>
    Promise.all([
      api<{ enabled: boolean }>("/auth/google/config").catch(() => ({ enabled: false })),
      api<{ connected: boolean; email: string }>("/integrations/google/status").catch(() => ({ connected: false, email: "" })),
    ]).then(([c, st]) => {
      setConfig(c);
      setStatus(st);
    });
  useEffect(() => {
    load();
  }, []);

  if (!config || !status) return <Loading label="Checking Google Sheets…" />;
  if (!config.enabled) return null;
  return (
    <Receipt title="Google Sheets" kicker="Spreadsheet" stamp={status.connected ? "Connected" : "Not connected"} stampTone={status.connected ? "field" : "muted"}>
      {status.connected ? (
        <>
          <P muted>Connected as {status.email}. Paste a sheet link you have already opened with Osalytix.</P>
          <Field label="Google Sheets link or ID" value={link} onChangeText={setLink} autoCapitalize="none" autoCorrect={false} placeholder="https://docs.google.com/spreadsheets/d/…" />
          <Button
            kind="secondary"
            label="Find the sheet"
            busy={busy}
            disabled={!link.trim()}
            onPress={() =>
              act(async () => {
                const id = sheetId(link);
                const found = await api<{ title: string; tabs: Tab[] }>(`/integrations/google/spreadsheets/${encodeURIComponent(id)}`);
                setSheet({ id, ...found });
                setTab(found.tabs[0]?.id ?? null);
              })
            }
          />
          {sheet ? (
            <>
              <Text style={[s.listTitle, { marginTop: space(2) }]}>{sheet.title}</Text>
              {sheet.tabs.map((t) => (
                <ListItem
                  key={t.id}
                  title={`${t.id === tab ? "✓ " : ""}${t.title}`}
                  meta={`${exact(t.rows)} ROWS · ${exact(t.columns)} COLUMNS`}
                  onPress={() => setTab(t.id)}
                />
              ))}
              <Button
                label="Import this sheet"
                busy={busy}
                onPress={() =>
                  act(() =>
                    intoNewFile(`${sheet.title}${sheet.tabs.length > 1 ? ` - ${sheet.tabs.find((t) => t.id === tab)?.title ?? ""}` : ""}`, (p) => `${p}/google-sheets/import`, {
                      spreadsheet_id: sheet.id,
                      sheet_id: tab,
                    }),
                  )
                }
              />
            </>
          ) : null}
          <P muted>If a sheet is not found, choose it once with Google's picker on the website; after that it can be imported here.</P>
          <Button
            kind="ghost"
            label={`Disconnect ${status.email}`}
            disabled={busy}
            onPress={() =>
              act(async () => {
                await api("/integrations/google", { method: "DELETE" });
                await load();
              })
            }
          />
        </>
      ) : (
        <>
          <P muted>Connecting Google needs your browser session, so it is done once on the website. Imports then work here too.</P>
          <Button kind="secondary" label="Connect on the website" onPress={() => Linking.openURL(`${SITE}/workspace`)} />
          <Button kind="ghost" label="I connected it — check again" onPress={() => act(load)} disabled={busy} />
        </>
      )}
    </Receipt>
  );
}

function Connectors({ busy, act, intoNewFile, setNotice }: Shared & { setNotice: (text: string) => void }) {
  const [platforms, setPlatforms] = useState<Platform[] | null>(null);
  const [form, setForm] = useState<{ id: string; values: Record<string, string> } | null>(null);
  const [browsing, setBrowsing] = useState<{ platform: Platform; trail: Crumb[]; items: Item[] } | null>(null);
  const [preview, setPreview] = useState<{ label: string; columns: string[]; rows: string[][] } | null>(null);
  const [query, setQuery] = useState("");

  const reload = () => api<Platform[]>("/connectors").then(setPlatforms);
  useEffect(() => {
    reload().catch(() => setPlatforms([]));
  }, []);

  async function list(platform: Platform, trail: Crumb[]) {
    setPreview(null);
    const parent = trail[trail.length - 1]?.id ?? null;
    const items = await api<Item[]>(`/connectors/${platform.id}/sources${parent ? `?parent=${encodeURIComponent(parent)}` : ""}`);
    setBrowsing({ platform, trail, items });
  }

  if (platforms === null) return <Loading label="Loading data platforms…" />;
  if (!platforms.length) return null;
  const ready = platforms.filter((p) => p.configured !== false);
  const unavailable = platforms.filter((p) => p.configured === false);
  const doImport = (platform: Platform, sourceId: string, title: string) =>
    act(() => intoNewFile(`${platform.label} - ${title}`, (p) => `${p}/connectors/${platform.id}/import`, { source_id: sourceId }));

  return (
    <>
      <H>Accounting systems and databases</H>
      {!ready.length ? <P muted>No data platforms are set up on this server yet.</P> : null}
      {ready.map((platform) => (
        <Card key={platform.id}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space(2) }}>
            <Text style={[s.listTitle, { flex: 1 }]}>{platform.label}</Text>
            {platform.connected ? <Stamp label="Connected" /> : null}
          </View>
          <P muted>{platform.description}</P>
          {platform.connected ? <Text style={s.meta}>CONNECTED AS {platform.account.toUpperCase()}</Text> : null}
          {!platform.connected ? (
            platform.kind === "credentials" ? (
              <Button kind="secondary" label={`Connect ${platform.label}`} disabled={busy} onPress={() => setForm({ id: platform.id, values: {} })} />
            ) : (
              <>
                <P muted>This platform signs in through your browser, so connect it once on the website. You can then choose and import data here.</P>
                <Button kind="secondary" label="Connect on the website" onPress={() => Linking.openURL(`${SITE}/workspace`)} />
              </>
            )
          ) : (
            <View style={s.row}>
              <Button label="Choose data" disabled={busy} onPress={() => act(() => list(platform, []))} />
              <Button
                kind="ghost"
                label="Disconnect"
                disabled={busy}
                onPress={() =>
                  act(async () => {
                    await api(`/connectors/${platform.id}`, { method: "DELETE" });
                    setBrowsing(null);
                    await reload();
                  })
                }
              />
            </View>
          )}
          {form?.id === platform.id ? (
            <View style={{ gap: space(2), marginTop: space(2) }}>
              {platform.fields.map((field) =>
                field.options?.length ? (
                  <Pick
                    key={field.name}
                    label={field.label}
                    value={TLS[form.values[field.name] ?? ""] ?? "Server default"}
                    options={["Server default", ...field.options.map((o) => TLS[o] ?? o)]}
                    onChange={(label) => {
                      const option = field.options!.find((o) => (TLS[o] ?? o) === label) ?? "";
                      setForm({ id: platform.id, values: { ...form.values, [field.name]: option } });
                    }}
                  />
                ) : (
                  <Field
                    key={field.name}
                    label={field.label}
                    placeholder={field.placeholder}
                    secureTextEntry={field.secret}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="off"
                    value={form.values[field.name] ?? ""}
                    onChangeText={(v) => setForm({ id: platform.id, values: { ...form.values, [field.name]: v } })}
                  />
                ),
              )}
              <Button
                label="Connect"
                busy={busy}
                onPress={() =>
                  act(async () => {
                    await api(`/connectors/${platform.id}/credentials`, { body: { values: form.values } });
                    setForm(null);
                    await reload();
                    setNotice(`${platform.label} connected.`);
                  })
                }
              />
              <Button kind="ghost" label="Cancel" onPress={() => setForm(null)} />
            </View>
          ) : null}
          {browsing?.platform.id === platform.id ? (
            <View style={{ marginTop: space(2) }}>
              <View style={s.row}>
                <Button kind="ghost" label={platform.label} onPress={() => act(() => list(platform, []))} />
                {browsing.trail.map((crumb, i) => (
                  <Button key={crumb.id} kind="ghost" label={`/ ${crumb.label}`} onPress={() => act(() => list(platform, browsing.trail.slice(0, i + 1)))} />
                ))}
              </View>
              {!browsing.items.length ? <P muted>Nothing to show here.</P> : null}
              {browsing.items.map((item) => (
                <ListItem
                  key={item.id}
                  title={item.container ? item.label : `Import ${item.label}`}
                  meta={typeof item.rows === "number" ? `ABOUT ${exact(item.rows)} ROWS` : undefined}
                  onPress={() =>
                    item.container
                      ? act(() => list(platform, [...browsing.trail, { id: item.id, label: item.label }]))
                      : doImport(platform, item.id, item.label)
                  }
                  right={
                    !item.container && platform.queries ? (
                      <Button
                        kind="ghost"
                        label="Preview"
                        disabled={busy}
                        onPress={() =>
                          act(async () => {
                            const result = await api<{ columns: string[]; rows: string[][] }>(`/connectors/${platform.id}/preview`, { body: { source_id: item.id } });
                            setPreview({ label: item.label, ...result });
                          })
                        }
                      />
                    ) : undefined
                  }
                />
              ))}
              {preview ? (
                <Receipt title={`Preview · ${preview.label}`} stamp="Sample">
                  <Table columns={preview.columns} rows={preview.rows} />
                </Receipt>
              ) : null}
              {platform.queries ? (
                <Disclosure title="Import your own SELECT query">
                  <Field
                    label="SELECT query"
                    value={query}
                    onChangeText={setQuery}
                    multiline
                    maxLength={10000}
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="SELECT region, amount FROM sales.orders WHERE year = 2026"
                    style={{ fontFamily: font.mono }}
                  />
                  <P muted>One read-only SELECT, without comments. Writes, extra statements and locks are refused.</P>
                  <Button
                    kind="secondary"
                    label="Import query result"
                    disabled={busy || !query.trim()}
                    onPress={() => doImport(platform, `query/${encodeURIComponent(query.trim())}`, "Custom query")}
                  />
                </Disclosure>
              ) : null}
            </View>
          ) : null}
        </Card>
      ))}
      {unavailable.length ? (
        <P muted>Not set up on this server yet: {unavailable.map((p) => p.label).join(", ")}.</P>
      ) : null}
    </>
  );
}

function DatabaseSources({
  source,
  busy,
  setBusy,
  setError,
  setNotice,
}: {
  source: Source;
  busy: boolean;
  setBusy: (v: boolean) => void;
  setError: (v: string) => void;
  setNotice: (v: string) => void;
}) {
  const nav = useNav();
  const base = `/workspaces/${source.workspaceId}`;
  const dataPath = `${base}/datasets/${source.datasetId}`;
  const [sources, setSources] = useState<DbSource[] | null>(null);
  const [history, setHistory] = useState<ImportRecord[]>([]);
  const [feedVersion, setFeedVersion] = useState<number | null>(null);
  const [sourceId, setSourceId] = useState("");
  const [tableIndex, setTableIndex] = useState(0);
  const [columns, setColumns] = useState<string[]>([]);
  const [mode, setMode] = useState<"upload" | "refresh">("upload");
  const [attempt, setAttempt] = useState<ImportRequest | null>(null);
  const [result, setResult] = useState<ImportRecord | null>(null);
  const [loadError, setLoadError] = useState("");

  const load = () =>
    Promise.all([
      api<{ sources: DbSource[] }>(`${base}/sources`),
      api<{ imports: ImportRecord[] }>(`${dataPath}/source-imports`),
      api<{ feed: { version: number } | null }>(`${dataPath}/refresh`),
    ])
      .then(([catalog, imports, overview]) => {
        setSources(catalog.sources);
        setHistory(imports.imports);
        setFeedVersion(overview.feed?.version ?? null);
        const first = catalog.sources.find((v) => v.enabled);
        setSourceId((current) => (catalog.sources.some((v) => v.enabled && v.id === current) ? current : first?.id ?? ""));
        setColumns((current) => (current.length ? current : first?.tables[0]?.columns ?? []));
      })
      .catch((cause) => {
        setSources([]);
        setLoadError(why(cause, "Sources could not be loaded."));
      });
  useEffect(() => {
    load();
  }, [dataPath]);

  if (sources === null) return <Loading label="Loading approved database sources…" />;
  if (loadError) return null;
  const chosen = sources.find((v) => v.id === sourceId && v.enabled);
  const table = chosen?.tables[tableIndex] ?? chosen?.tables[0];
  const selected = table?.columns.filter((c) => columns.includes(c)) ?? [];

  async function importSource() {
    let body = attempt;
    if (!body) {
      if (!chosen || !table || !selected.length) return;
      body = {
        request_id: newRequestId(),
        source_id: chosen.id,
        source_version: chosen.version,
        schema_name: table.schema,
        table: table.table,
        columns: selected,
        mode,
        expected_feed_version: mode === "refresh" ? feedVersion : null,
      };
    }
    setAttempt(body);
    setBusy(true);
    setError("");
    try {
      const saved = await api<ImportRecord>(`${dataPath}/source-imports`, { body });
      setResult(saved);
      setHistory((all) => [saved, ...all.filter((v) => v.id !== saved.id)]);
      if (saved.status === "imported") setNotice("Import saved as a new file in this dataset. Choose it from the file picker to review its meaning.");
    } catch (cause) {
      setError(why(cause, "The result could not be checked. Retry the same attempt."));
    } finally {
      setBusy(false);
    }
  }

  const record = (r: ImportRecord) => (
    <View key={r.id} style={{ gap: space(1), paddingVertical: space(2), borderBottomWidth: 1, borderBottomColor: color.border }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space(2) }}>
        <Text style={[s.listTitle, { flex: 1 }]}>
          {r.selection.table.schema}.{r.selection.table.table}
        </Text>
        <Stamp label={r.status} tone={r.status === "failed" ? "danger" : r.status === "extracting" ? "saffron" : "field"} />
      </View>
      <Text style={s.meta}>
        {r.selection.table.columns.length} FIELDS · {r.snapshot ? `${exact(r.snapshot.row_count)} ROWS · READ ${r.snapshot.extracted_at.slice(0, 19).replace("T", " ")} UTC` : `${r.created_at.slice(0, 19).replace("T", " ")} UTC`}
      </Text>
      {r.status === "failed" ? <P muted>{FAILURES[r.failure_code ?? ""] ?? "Nothing new was published by this attempt. Check the source settings, then start a new attempt."}</P> : null}
      {r.status === "extracting" ? <P muted>Refresh this list to check again.</P> : null}
      {r.status === "staged" ? <Button kind="ghost" label="Review staged refresh" onPress={() => nav.push({ name: "refresh", source })} /> : null}
    </View>
  );

  return (
    <>
      <Kicker>Approved connections</Kicker>
      <H>Database data into {source.datasetName}</H>
      <P muted>Choose an approved table. Osalytix saves a read-only copy for you to review.</P>
      {!sources.some((v) => v.enabled) ? (
        <Empty title="No database source yet" text="An operator can register a read-only PostgreSQL connection for this workspace." />
      ) : (
        <>
          <Pick
            label="Approved source"
            value={chosen?.label ?? ""}
            options={sources.filter((v) => v.enabled).map((v) => v.label)}
            onChange={(label) => {
              const next = sources.find((v) => v.enabled && v.label === label);
              if (!next || attempt) return;
              setSourceId(next.id);
              setTableIndex(0);
              setColumns(next.tables[0]?.columns ?? []);
            }}
          />
          <Pick
            label="Source table"
            value={table ? `${table.schema}.${table.table}` : ""}
            options={(chosen?.tables ?? []).map((t) => `${t.schema}.${t.table}`)}
            onChange={(label) => {
              const index = (chosen?.tables ?? []).findIndex((t) => `${t.schema}.${t.table}` === label);
              if (index < 0 || attempt) return;
              setTableIndex(index);
              setColumns(chosen?.tables[index]?.columns ?? []);
            }}
          />
          <Disclosure title={`Fields to import (${selected.length})`}>
            {table?.columns.map((c) => (
              <Toggle key={c} label={c} value={columns.includes(c)} onChange={(on) => !attempt && setColumns(on ? [...columns, c] : columns.filter((v) => v !== c))} />
            ))}
          </Disclosure>
          <Choice
            label="Import action"
            value={mode}
            onChange={(next) => !attempt && (next === "upload" || feedVersion !== null) && setMode(next)}
            options={[
              ["upload", "New snapshot"],
              ["refresh", "Stage refresh"],
            ]}
          />
          <P muted>
            {mode === "upload"
              ? "This saves a new file. Review its meaning before calculating from it."
              : "This stages a full replacement. You review and activate it under Refresh & alerts."}
          </P>
          {feedVersion === null ? <P muted>To stage a refresh, set up refresh for this file first.</P> : null}
          {chosen ? <Text style={s.meta}>COMPLETE SNAPSHOTS ONLY · UP TO {exact(chosen.max_rows)} ROWS · APPROVED FIELDS ONLY</Text> : null}
          {!result ? (
            <Button
              label={busy ? "Reading approved source…" : attempt ? "Retry same attempt" : mode === "refresh" ? "Stage source refresh" : "Import snapshot"}
              onPress={importSource}
              busy={busy}
              disabled={!attempt && (!chosen || !table || !selected.length || (mode === "refresh" && feedVersion === null))}
            />
          ) : null}
          {attempt && !result && !busy ? <P muted>Retry checks the same attempt, so a lost connection does not create a duplicate.</P> : null}
          {attempt && !busy ? (
            <Button
              kind="ghost"
              label={result ? "Choose another import" : "Start a new attempt"}
              onPress={() => {
                setAttempt(null);
                setResult(null);
              }}
            />
          ) : null}
          {result ? record(result) : null}
          <Disclosure title="Connection settings">
            <P muted>Disconnecting prevents future imports. Saved files and results stay in your workspace.</P>
            <Button
              kind="danger"
              label="Disconnect selected source"
              disabled={busy || !!attempt || !chosen}
              onPress={async () => {
                if (!chosen) return;
                setBusy(true);
                setError("");
                try {
                  await api(`${base}/sources/${chosen.id}/disconnect`, { body: { expected_version: chosen.version } });
                  setSourceId("");
                  setColumns([]);
                  setNotice("Source disconnected. Your saved imports are still available.");
                  await load();
                } catch (cause) {
                  setError(why(cause, "The source could not be disconnected."));
                } finally {
                  setBusy(false);
                }
              }}
            />
          </Disclosure>
        </>
      )}
      <Button kind="secondary" label="Refresh sources" onPress={load} disabled={busy} />
      {history.filter((v) => v.id !== result?.id).length ? (
        <Disclosure title={`Your saved import attempts (${history.filter((v) => v.id !== result?.id).length})`}>
          {history.filter((v) => v.id !== result?.id).map(record)}
        </Disclosure>
      ) : null}
    </>
  );
}
