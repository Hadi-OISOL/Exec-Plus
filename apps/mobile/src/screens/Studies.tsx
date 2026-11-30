/* Use case: The phone app's studies and study dashboards for one data file (the website's Studies & dashboards view).
What it does: Runs suggested or custom studies, reopens and reruns saved versions, compares two versions, manages six-pin study dashboards and downloads exact PDF, Excel or CSV exports. */

import { ReactNode, useEffect, useState } from "react";
import { Modal, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { MIME, api, downloadAndShare, rootOf, Source } from "../api";
import { useNav } from "../nav";
import { color, font, space } from "../theme";
import {
  Bars,
  Button,
  Chip,
  Choice,
  Disclosure,
  Empty,
  Field,
  Figure,
  H,
  Kicker,
  Lines,
  ListItem,
  Loading,
  Notice,
  P,
  Pick,
  Receipt,
  Screen,
  Stamp,
  Table,
  Trend,
  exact,
  s,
  when,
  why,
} from "../ui";

type Method = { kind: string; column?: string; aggregation?: string; group_by?: string[]; filters?: object[]; order?: string[] };
type Suggestion = { id: string; component: string; method: Method; question: string; reason: string };
type Views = {
  state: string;
  domain?: string;
  revision_id: string;
  understanding_id: string;
  dismissed?: string[];
  recommendations: Suggestion[];
  columns?: { name: string; role: string }[];
  limitations: string[];
};
type Version = {
  id: string;
  number: number;
  upload_id: string;
  question: string;
  created_at: string;
  method: Method;
  evidence: { component: string; source_uploaded_at: string; method_version: string };
};
type Study = { id: string; name: string; owner_id: string; shared: boolean; versions: Version[] };
type Grid = { columns: string[]; rows: unknown[][]; coverage?: Grid };
type Result = { study: Study; version: Version; display: Grid; sample_count: number; unit: string; limitations: string[] };
type Board = { id: string; name: string; owner_id: string; shared: boolean; version: number; pins: string[] };
type Comparison = {
  comparable: boolean;
  before: Result;
  after: Result;
  differences: { group: unknown[]; before: string | null; after: string | null; delta: string | null }[];
  limitation: string;
};

const FORMATS = [
  ["pdf", "PDF report", MIME.pdf, "pdf"],
  ["xlsx", "Excel", MIME.xlsx, "xlsx"],
  ["csv", "CSV + evidence", MIME.zip, "zip"],
] as const;

export function Sheet({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: color.paper }} edges={["top", "bottom"]}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space(4), paddingVertical: space(2), borderBottomWidth: 1, borderBottomColor: color.line }}>
          <Text style={{ flex: 1, fontFamily: font.serif, fontSize: 20, color: color.ink }} numberOfLines={1} accessibilityRole="header">
            {title}
          </Text>
          <Button kind="ghost" label="Close" onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={{ padding: space(4), paddingBottom: space(16), gap: space(4) }}>{children}</ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export function ExportChoices({ path, name, label = "Download" }: { path: string; name: string; label?: string }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  async function get(format: string, mime: string, extension: string) {
    setBusy(format);
    setError("");
    try {
      await downloadAndShare(`${path}.${format}?chart=0`, `${name}.${extension}`, mime);
    } catch (cause) {
      setError(why(cause, "Download failed. Try again."));
    } finally {
      setBusy("");
    }
  }
  return (
    <View style={{ gap: space(2), marginTop: space(2) }}>
      <Kicker>{label}</Kicker>
      <View style={s.row}>
        {FORMATS.map(([format, text, mime, extension]) => (
          <Chip key={format} label={busy === format ? "Preparing…" : text} disabled={!!busy} onPress={() => get(format, mime, extension)} />
        ))}
      </View>
      <P muted>Excel keeps every value as exact text. A downloaded copy cannot be recalled after sharing.</P>
      <Notice text={error} tone="error" />
    </View>
  );
}

export function StudyResult({ value, workspacePath }: { value: Result; workspacePath: string }) {
  const component = value.version.evidence.component;
  const columns = value.display.columns;
  const rows = value.display.rows;
  const series =
    columns.length === 2 && rows.length > 1 && rows.every((r) => Number.isFinite(Number(r[1])))
      ? rows.map((r) => ({ label: String(r[0]), value: r[1] }))
      : null;
  return (
    <Receipt
      kicker={`Version ${value.version.number} · ${value.study.shared ? "workspace" : "private"}`}
      title={value.study.name}
      stamp="Double-checked"
      footer={`${exact(value.sample_count)} matching records · unit ${value.unit}`}
    >
      <P>{value.version.question}</P>
      <Text style={[s.meta, { marginTop: space(1) }]}>SOURCE UPLOADED {when(value.version.evidence.source_uploaded_at).toUpperCase()}</Text>
      {component === "card" ? (
        <View style={{ marginTop: space(3) }}>
          <Figure value={rows[0]?.[rows[0].length - 1] ?? "No matching values"} unit={value.unit} />
        </View>
      ) : (
        <>
          {series && component === "line" ? <Trend rows={series} /> : series && ["bar", "distribution"].includes(component) ? <Bars rows={series} /> : null}
          <Table columns={columns} rows={rows} />
        </>
      )}
      {value.display.coverage && value.version.method.kind === "metric" ? (
        <Disclosure title="Sample coverage and missing values">
          <Table columns={value.display.coverage.columns} rows={value.display.coverage.rows} />
        </Disclosure>
      ) : null}
      <Lines items={value.limitations} />
      <Disclosure title="Study method and evidence">
        <Text style={s.meta}>{value.version.evidence.method_version}</Text>
      </Disclosure>
      <ExportChoices path={`${workspacePath}/study-versions/${value.version.id}/export`} name={`study-${value.study.name}-v${value.version.number}`} />
    </Receipt>
  );
}

export function StudiesScreen({ source }: { source: Source }) {
  const nav = useNav();
  const root = rootOf(source);
  const datasetPath = `/workspaces/${source.workspaceId}/datasets/${source.datasetId}`;
  const workspacePath = `/workspaces/${source.workspaceId}`;
  const [me, setMe] = useState("");
  const [views, setViews] = useState<Views | null>(null);
  const [studies, setStudies] = useState<Study[]>([]);
  const [boards, setBoards] = useState<Board[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [board, setBoard] = useState<{ board: Board; studies: Result[] } | null>(null);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"distribution" | "missingness" | "metric">("distribution");
  const [column, setColumn] = useState("");
  const [group, setGroup] = useState("");
  const [aggregation, setAggregation] = useState("sum");
  const [order, setOrder] = useState("");
  const [before, setBefore] = useState("");
  const [after, setAfter] = useState("");
  const [boardName, setBoardName] = useState("");
  const [pinTo, setPinTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  async function refresh() {
    setStudies(await api<Study[]>(`${datasetPath}/studies`));
    setBoards(await api<Board[]>(`${workspacePath}/study-boards`));
  }

  useEffect(() => {
    let live = true;
    api<{ id: string }>("/auth/me").then((u) => live && setMe(u.id)).catch(() => undefined);
    Promise.all([api<Views>(`${root}/adaptive-views`), api<Study[]>(`${datasetPath}/studies`), api<Board[]>(`${workspacePath}/study-boards`)])
      .then(([v, st, b]) => {
        if (!live) return;
        setViews(v);
        setStudies(st);
        setBoards(b);
      })
      .catch((e) => live && setError(why(e, "Could not load studies.")))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [root]);

  async function action(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNote("");
    try {
      await task();
    } catch (cause) {
      setError(why(cause, "Could not complete the study action."));
    } finally {
      setBusy(false);
    }
  }

  async function create(method: Method, question: string) {
    if (!views) return;
    const next = await api<Result>(`${root}/studies`, {
      body: { name: (name || question).slice(0, 100), question, method, revision_id: views.revision_id, understanding_id: views.understanding_id },
    });
    setResult(next);
    setComparison(null);
    setNote("Study saved privately with its original evidence.");
    await refresh();
  }

  async function updateBoard(next: Board, pins: string[], shared = next.shared) {
    await api(`${workspacePath}/study-boards/${next.id}`, {
      method: "PATCH",
      body: { name: next.name, shared, pins, expected_version: next.version },
    });
    setBoard(null);
    await refresh();
  }

  async function dismiss(dismissed: string[]) {
    if (!views) return;
    await api(`${root}/adaptive-views/dismissals`, { body: { understanding_id: views.understanding_id, dismissed } });
    setViews(await api<Views>(`${root}/adaptive-views`));
  }

  const usable = views?.columns?.filter((c) => !["identifier", "ignored"].includes(c.role)) ?? [];
  const groups = usable.filter((c) => ["dimension", "ordinal"].includes(c.role) && c.name !== column);
  const mine = boards.filter((b) => b.owner_id === me);
  const target = mine.find((b) => b.id === pinTo);
  const versions = studies.flatMap((st) => st.versions.map((v) => ({ id: v.id, label: `${st.name} · v${v.number}`, study: st.id })));
  const beforeStudy = versions.find((v) => v.id === before)?.study;

  return (
    <Screen kicker="Your analysis library" title="Studies & dashboards" onBack={nav.back}>
      <P muted>Explore a question once, keep the answer, compare versions and pin useful results to a dashboard. Every run keeps its original evidence.</P>
      <Notice text={error} tone="error" />
      <Notice text={note} tone="success" />
      {loading ? <Loading label="Reading confirmed data meaning…" /> : null}


      {views?.state === "needs_review" ? (
        <Notice text="Confirm what this file's columns mean to unlock study suggestions and new studies." />
      ) : null}

      {views?.state === "ready" ? (
        <>
          <H>Suggested studies</H>
          {views.domain ? <P muted>Recommended for {views.domain}. Your goal shapes suggestions privately.</P> : null}
          <Field label="Study name (optional)" value={name} onChangeText={setName} maxLength={100} placeholder="Give this investigation a name" />
          {views.recommendations.map((item) => (
            <Receipt key={item.id} kicker={item.component} title={item.question}>
              <P muted>{item.reason}</P>
              <View style={[s.row, { marginTop: space(3) }]}>
                <Button label="Run & save study" busy={busy} onPress={() => action(() => create(item.method, item.question))} style={{ flexGrow: 1 }} />
                <Button kind="ghost" label="Dismiss" disabled={busy} onPress={() => action(() => dismiss([...(views.dismissed ?? []), item.id]))} />
              </View>
            </Receipt>
          ))}
          {!views.recommendations.length ? <P muted>No supported suggestions remain. Review units and roles, or restore dismissed suggestions.</P> : null}
          {views.dismissed?.length ? <Button kind="ghost" label="Restore dismissed suggestions" disabled={busy} onPress={() => action(() => dismiss([]))} /> : null}
          <Disclosure title="Build a descriptive study">
            <Choice
              label="Study method"
              options={[
                ["distribution", "Responses"],
                ["missingness", "Missing"],
                ["metric", "Measure"],
              ]}
              value={kind}
              onChange={setKind}
            />
            <Pick label="Study column" options={usable.map((c) => c.name)} value={column} onChange={setColumn} />
            <Pick label="Compare groups" options={["All records", ...groups.map((c) => c.name)]} value={group || "All records"} onChange={(v) => setGroup(v === "All records" ? "" : v)} />
            {kind === "metric" ? <Pick label="Aggregation" options={["sum", "avg", "count", "min", "max"]} value={aggregation} onChange={setAggregation} /> : null}
            {kind === "distribution" ? (
              <Field
                label="Category order (comma separated)"
                help="Required for ordinal responses."
                value={order}
                onChangeText={setOrder}
                maxLength={2000}
                placeholder="Disagree, Neutral, Agree"
              />
            ) : null}
            <Button
              label="Run descriptive study"
              busy={busy}
              disabled={!column}
              onPress={() =>
                action(() =>
                  create(
                    {
                      kind,
                      column,
                      aggregation: kind === "metric" ? aggregation : "count",
                      group_by: group ? [group] : [],
                      order: kind === "distribution" ? order.split(",").map((v) => v.trim()).filter(Boolean) : [],
                    },
                    `${kind === "metric" ? aggregation : kind} of ${column}${group ? ` by ${group}` : ""}`,
                  ),
                )
              }
            />
          </Disclosure>
          <Lines items={views.limitations} />
        </>
      ) : null}

      <H>Saved studies</H>
      <P muted>Sharing makes the question, method and all versions visible to workspace members.</P>
      {!loading && !studies.length ? <Empty title="No studies yet." text="Run a suggested study to start your evidence library." /> : null}
      {studies.map((item) => (
        <View key={item.id} style={{ gap: space(1) }}>
          <ListItem
            title={item.name}
            hint={item.versions[item.versions.length - 1]?.question}
            meta={`${item.versions.length} VERSION${item.versions.length === 1 ? "" : "S"} · ${item.shared ? "WORKSPACE" : "PRIVATE"}`}
            right={<Stamp label={item.shared ? "Shared" : "Private"} tone="muted" />}
          />
          <View style={s.row}>
            {item.versions.map((v) => (
              <Chip
                key={v.id}
                label={`Open v${v.number}`}
                disabled={busy}
                onPress={() =>
                  action(async () => {
                    setComparison(null);
                    setResult(await api<Result>(`${workspacePath}/study-versions/${v.id}`));
                  })
                }
              />
            ))}
            {item.owner_id === me ? (
              <>
                <Chip
                  label={item.shared ? "Make private" : "Share with workspace"}
                  disabled={busy}
                  onPress={() =>
                    action(async () => {
                      await api(`${workspacePath}/studies/${item.id}`, { method: "PATCH", body: { shared: !item.shared } });
                      setResult(null);
                      setBoard(null);
                      await refresh();
                    })
                  }
                />
                <Chip
                  label="Rerun on this file"
                  disabled={busy || views?.state !== "ready"}
                  onPress={() =>
                    action(async () => {
                      if (!views) return;
                      setResult(
                        await api<Result>(`${workspacePath}/studies/${item.id}/rerun`, {
                          body: {
                            upload_id: source.upload.id,
                            parent_id: item.versions[item.versions.length - 1]?.id,
                            revision_id: views.revision_id,
                            understanding_id: views.understanding_id,
                          },
                        }),
                      );
                      await refresh();
                      setNote("New study version saved. The original is unchanged.");
                    })
                  }
                />
              </>
            ) : null}
          </View>
        </View>
      ))}

      {versions.length > 1 ? (
        <Disclosure title="Compare study versions">
          <Pick label="Earlier version" options={versions.map((v) => v.label)} value={versions.find((v) => v.id === before)?.label ?? ""} onChange={(l) => { setBefore(versions.find((v) => v.label === l)?.id ?? ""); setAfter(""); }} />
          {beforeStudy ? (
            <Pick
              label="Later version"
              options={versions.filter((v) => v.study === beforeStudy && v.id !== before).map((v) => v.label)}
              value={versions.find((v) => v.id === after)?.label ?? ""}
              onChange={(l) => setAfter(versions.find((v) => v.label === l)?.id ?? "")}
            />
          ) : null}
          <Button
            label="Compare evidence"
            busy={busy}
            disabled={!before || !after}
            onPress={() =>
              action(async () => {
                setComparison(await api<Comparison>(`${workspacePath}/study-comparison?before=${encodeURIComponent(before)}&after=${encodeURIComponent(after)}`));
              })
            }
          />
        </Disclosure>
      ) : null}

      <Sheet title="Version comparison" open={!!comparison} onClose={() => setComparison(null)}>
      {comparison ? (
        <>
          <Receipt title="Version comparison" stamp={comparison.comparable ? "Comparable" : "Not comparable"} stampTone={comparison.comparable ? "field" : "danger"}>
            <P muted>{comparison.limitation}</P>
            {comparison.differences.length ? (
              <Table
                columns={["Group", "Earlier", "Later", "Change"]}
                rows={comparison.differences.map((d) => [d.group.map(String).join(" / ") || "All", d.before, d.after, d.delta])}
              />
            ) : null}
          </Receipt>
          <StudyResult value={comparison.before} workspacePath={workspacePath} />
          <StudyResult value={comparison.after} workspacePath={workspacePath} />
        </>
      ) : null}
      </Sheet>

      <H>Study dashboards</H>
      <P muted>Pin up to six saved results. These are saved snapshots; rerun a study for new evidence. Shared dashboards need shared studies.</P>
      <Field label="New dashboard name" value={boardName} onChangeText={setBoardName} maxLength={100} />
      <Button
        kind="secondary"
        label="Create study dashboard"
        busy={busy}
        disabled={!boardName.trim()}
        onPress={() =>
          action(async () => {
            const made = await api<Board>(`${workspacePath}/study-boards`, { body: { name: boardName.trim() } });
            setPinTo(made.id);
            setBoardName("");
            await refresh();
          })
        }
      />
      {!loading && !boards.length ? <P muted>Create a dashboard, then pin the saved results you want to see together.</P> : null}
      {boards.map((item) => (
        <View key={item.id} style={{ gap: space(1) }}>
          <ListItem
            title={item.name}
            meta={`${item.pins.length}/6 PINS · VERSION ${item.version} · ${item.shared ? "WORKSPACE" : "PRIVATE"}`}
            onPress={busy ? undefined : () => action(async () => setBoard(await api(`${workspacePath}/study-boards/${item.id}`)))}
          />
          {item.owner_id === me ? (
            <View style={s.row}>
              <Chip label={item.shared ? "Make private" : "Share dashboard"} disabled={busy} onPress={() => action(() => updateBoard(item, item.pins, !item.shared))} />
              {item.pins.length ? <Chip label="Clear all pins" disabled={busy} onPress={() => action(() => updateBoard(item, []))} /> : null}
              {item.pins.map((pin, i) => (
                <Chip key={pin} label={`Remove pin ${i + 1}`} disabled={busy} onPress={() => action(() => updateBoard(item, item.pins.filter((p) => p !== pin)))} />
              ))}
            </View>
          ) : null}
        </View>
      ))}

      <Sheet title={board?.board.name ?? "Dashboard"} open={!!board} onClose={() => setBoard(null)}>
      {board ? (
        <View style={{ gap: space(4) }}>
          <P muted>Each card keeps its saved source and study version. Opening verifies the evidence; it does not rerun the studies.</P>
          {board.studies.length ? (
            <ExportChoices path={`${workspacePath}/study-boards/${board.board.id}/export`} name={`dashboard-${board.board.name}`} label="Download saved dashboard" />
          ) : (
            <P muted>Run a study and pin a result here.</P>
          )}
          {board.studies.map((item) => (
            <StudyResult key={item.version.id} value={item} workspacePath={workspacePath} />
          ))}
        </View>
      ) : null}
      </Sheet>
      <Sheet title={result?.study.name ?? "Study"} open={!!result} onClose={() => setResult(null)}>
      {result ? (
        <>
          <StudyResult value={result} workspacePath={workspacePath} />
          {mine.length ? (
            <View style={{ gap: space(2) }}>
              <Pick label="Pin to a dashboard" options={mine.map((b) => `${b.name} (${b.pins.length}/6)`)} value={target ? `${target.name} (${target.pins.length}/6)` : ""} onChange={(label) => setPinTo(mine.find((b) => `${b.name} (${b.pins.length}/6)` === label)?.id ?? "")} />
              <Button
                kind="secondary"
                label="Pin this result"
                busy={busy}
                disabled={!target || target.pins.length >= 6 || target.pins.includes(result.version.id)}
                onPress={() =>
                  action(async () => {
                    if (target) await updateBoard(target, [...target.pins, result.version.id]);
                    setNote("Result pinned to the dashboard.");
                  })
                }
              />
            </View>
          ) : null}
        </>
      ) : null}
      <Notice text={error} tone="error" />
      <Notice text={note} tone="success" />
      </Sheet>
    </Screen>
  );
}
