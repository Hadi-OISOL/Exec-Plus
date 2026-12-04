/* Use case: The chat area of the phone app's main screen: talk to Osalytix about one data file.
What it does: Creates or reopens a private thread, sends questions as background jobs (live activity steps, stop, resume after the app returns, plain /ask fallback) and shows each answer as an agent-window card (bold headline, teal-dot points, gradient charts, "Double-checked" only on verified calculations) with exact figures, tables, bars or trend lines, compound results, patterns, data maps, quoted sources, calculation evidence, clarification choices, follow-ups, saving and PDF/Excel/CSV/PNG export. */

import { useEffect, useRef, useState } from "react";
import { AppState, Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, TextInput, View } from "react-native";
import { api, ApiError, downloadAndShare, MIME, newRequestId, rootOf, Source } from "../api";
import {
  activityStages,
  ConversationJob,
  eventStatusLabel,
  isTerminalJob,
  JobEvent,
  jobHeadline,
  jobsUnavailable,
  keepNewer,
  mergeJobEvents,
  stageLabel,
} from "../chat-job-values";
import { useNav } from "../nav";
import { Icon } from "../icons";
import { color, font, space } from "../theme";
import {
  Appear,
  Bars,
  Bullets,
  Button,
  Chip,
  Choice,
  Disclosure,
  ErrorText,
  Figure,
  Gradient,
  Kicker,
  Line,
  Lines,
  Loading,
  Notice,
  P,
  Receipt,
  Spark,
  Table,
  Trace,
  Toggle,
  Trend,
  exact,
  themed,
  s,
  why,
} from "../ui";

type Cell = string | number | boolean | null;
type Lineage = {
  query_id: string;
  dataset_name?: string;
  metric: string;
  aggregation: string;
  records_analyzed: number;
  grouping?: string[];
  sql: string;
  filters: string[];
  model_route: string | null;
  receipt?: { sources?: { revision_id: string; understanding_id?: string }[] };
};
type Numerical = {
  label?: string;
  value?: string | number;
  columns?: string[];
  rows?: Cell[][];
  records_analyzed?: number;
  matched_records?: number | null;
  lineage?: Lineage;
};
type Finding = {
  id: string;
  title: string;
  summary: string;
  score: string;
  support: number;
  strength?: "strong" | "weak";
  chart: { kind: string; x: string; y: string; points: { x: string; y: string; count?: number }[] };
  notes: string[];
};
type Correlations = { pearson: string | null; spearman: string | null };
type Patterns = {
  status: string;
  limitations: string[];
  findings?: Finding[];
  exploratory?: Finding[];
  pooled?: { support: number; statistics: Correlations; notes: string[] } | null;
  group_by?: string;
  columns?: string[];
  groups?: { id: string; label: string; rows: number; complete_pairs: number; status: string; statistics: Correlations | null }[];
  target?: { column: string; value: string };
  numeric?: { column: string; unit: string; target_mean: string | null; other_mean: string | null; difference: string | null; status: string }[];
  suggestions?: string[];
  reason?: string | null;
};
type Diagram = {
  title: string;
  description: string;
  row_meaning: string;
  total_fields: number;
  shown_fields: number;
  nodes: { id: string; kind: string; label: string; role: string; unit: string; currency: string; meaning: string }[];
  limitations: string[];
};
type Citation = { chunk_id: string; name: string; text: string };
type Action = { tool: string; label: string; metric?: string };
type Answer = Numerical & {
  kind?: string;
  message?: string;
  data?: Answer | null;
  additional_data?: Numerical[];
  derived?: { formula: string; columns: string[]; rows: Cell[][] };
  citations?: Citation[];
  coverage?: string;
  limitations?: string[];
  patterns?: Patterns;
  diagram?: Diagram;
  report?: { label: string; download_url: string };
  guidance?: { focus?: string; suggestions: string[]; definition_state: string; actions?: Action[] };
  sources?: { revision_id: string; understanding_id?: string }[];
  presentation?: { chart?: { type: string } | null; share_of_total?: { label: string; percent: string }[]; follow_ups?: string[] };
  narrative?: { segments: { statement_id: string; text: string }[] };
};
type Turn = {
  id: string;
  question: string;
  kind: string;
  status: string;
  message: string | null;
  job_id?: string | null;
  request_id?: string | null;
  review?: string | null;
  clarification?: { choices: string[] } | null;
  answer?: Answer | null;
};

function bodyOf(answer: unknown): Answer | null {
  if (!answer || typeof answer !== "object") return null;
  const value = answer as { answer?: Answer };
  return value.answer && typeof value.answer === "object" ? value.answer : (answer as Answer);
}

const flatten = (answer: Answer | null | undefined): Answer | null =>
  answer?.data ? { ...answer, ...answer.data, data: undefined } : answer ?? null;

function reviewNote(review: string | null | undefined) {
  if (review === "passed") return "Checked: numbers match the data, filters applied.";
  if (review?.startsWith("replanned:")) return "Checked: I corrected my plan to match your question before answering.";
  return "";
}

type Watched = { job: ConversationJob; events: JobEvent[]; question: string; requestId: string };
type Stalled = { question: string; requestId: string; jobId?: string; message: string; resumable: boolean; echo?: boolean };
const POLL_MS = 1500;

export function ChatView({
  workspaceId,
  source,
  threadId: initialThread,
  question: firstQuestion,
  onThread,
}: {
  workspaceId: string;
  source?: Source;
  threadId?: string;
  question?: string;
  onThread?: (id: string) => void;
}) {
  const [threadId, setThreadId] = useState(initialThread ?? "");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [loading, setLoading] = useState(!!initialThread);
  const [text, setText] = useState("");
  const [pending, setPending] = useState("");
  const [watched, setWatched] = useState<Watched | null>(null);
  const [stalled, setStalled] = useState<Stalled | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");
  const scroll = useRef<ScrollViewInstance>(null);
  const asked = useRef(false);
  const created = useRef("");
  const run = useRef(0);
  const current = useRef<Watched | null>(null);
  const jobsPath = `/workspaces/${workspaceId}/jobs`;

  const show = (next: Watched | null) => {
    current.current = next;
    setWatched(next);
  };
  const toEnd = (delay: number) => setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), delay);

  async function watch(start: Watched) {
    const token = ++run.current;
    const live = () => token === run.current;
    let state = start;
    show(state);
    setPending(start.question);
    setStalled(null);
    try {
      let after = state.events.reduce((most, e) => Math.max(most, e.sequence), 0);
      while (live()) {
        const [job, activity] = await Promise.all([
          api<ConversationJob>(`${jobsPath}/${state.job.id}`),
          api<{ events: JobEvent[]; next_sequence: number }>(`${jobsPath}/${state.job.id}/events?after=${after}`),
        ]);
        if (!live()) return;
        after = Math.max(after, activity.next_sequence);
        state = { ...state, job: keepNewer(current.current?.job ?? null, job), events: mergeJobEvents(state.events, activity.events) };
        show(state);
        if (isTerminalJob(state.job)) {
          const succeeded = state.job.status === "succeeded";
          const result = await api<{ turn: Turn; answer: Answer | null }>(`${jobsPath}/${state.job.id}/result`).catch((cause) => {
            if (succeeded) throw cause;
            return null;
          });
          if (!live()) return;
          if (result) setTurns((all) => [...all.filter((t) => t.id !== result.turn.id), { ...result.turn, answer: result.answer }]);
          if (!succeeded)
            setStalled({ question: state.question, requestId: state.requestId, message: `${jobHeadline(state.job)}.`, resumable: false, echo: !result });
          show(null);
          setPending("");
          setCancelling(false);
          toEnd(120);
          return;
        }
        await new Promise((r) => setTimeout(r, POLL_MS));
      }
    } catch (cause) {
      if (!live()) return;
      const status = cause instanceof ApiError ? cause.status : 0;
      const gone = status === 401 || status === 403 || status === 404;
      show(null);
      setPending("");
      setCancelling(false);
      setStalled({
        question: state.question,
        requestId: state.requestId,
        jobId: state.job.id,
        resumable: !gone,
        echo: true,
        message: gone ? why(cause, "This request is unavailable.") : "The connection was interrupted. Your request may still be running — check it before asking again.",
      });
    }
  }

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next !== "active") run.current += 1;
      else if (current.current) watch(current.current);
    });
    return () => {
      sub.remove();
      run.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!initialThread || initialThread === created.current) return;
    (async () => {
      try {
        const thread = await api<{ title: string; turns: Turn[] }>(`/workspaces/${workspaceId}/threads/${initialThread}`);
        const running = thread.turns.find((turn) => turn.status === "running" && turn.job_id);
        const loaded = await Promise.all(
          thread.turns.filter((turn) => turn !== running).map(async (turn) => {
            if (["ambiguous", "unsupported"].includes(turn.kind) || !["complete", "partial"].includes(turn.status)) return turn;
            try {
              const answer = await api(`/workspaces/${workspaceId}/threads/${initialThread}/turns/${turn.id}/answer`);
              return { ...turn, answer: bodyOf(answer) };
            } catch {
              return turn;
            }
          }),
        );
        setTurns(loaded);
        if (running?.job_id) {
          const job = await api<ConversationJob>(`${jobsPath}/${running.job_id}`);
          watch({ job, events: [], question: running.question, requestId: running.request_id ?? newRequestId() });
        }
      } catch (cause) {
        setError(why(cause, "Could not open this chat."));
      } finally {
        setLoading(false);
      }
    })();
  }, [initialThread, workspaceId]);

  useEffect(() => {
    if (firstQuestion && !asked.current) {
      asked.current = true;
      send(firstQuestion);
    }
  }, [firstQuestion]);

  async function send(question: string, requestId = newRequestId()) {
    const q = question.trim().slice(0, 500);
    if (!q || pending) return;
    setError("");
    setStalled(null);
    setText("");
    setPending(q);
    toEnd(50);
    let tid = threadId;
    try {
      if (!tid) {
        if (!source) throw new Error("Open a file first.");
        tid = (await api<{ id: string }>(`${rootOf(source)}/threads`, { method: "POST" })).id;
        created.current = tid;
        setThreadId(tid);
        onThread?.(tid);
      }
      const job = await api<ConversationJob>(`/workspaces/${workspaceId}/threads/${tid}/jobs`, { body: { question: q, request_id: requestId } });
      await watch({ job, events: [], question: q, requestId });
    } catch (cause) {
      if (tid && cause instanceof ApiError && jobsUnavailable(cause.status)) return askDirectly(tid, q, requestId);
      setPending("");
      setError(why(cause, "The question could not be answered."));
      setText(q);
    }
  }

  async function askDirectly(tid: string, q: string, requestId: string) {
    try {
      const result = await api<{ turn: Turn; answer: Answer | null }>(`/workspaces/${workspaceId}/threads/${tid}/ask`, {
        body: { question: q, request_id: requestId },
      });
      setTurns((all) => [...all, { ...result.turn, answer: result.answer }]);
    } catch (cause) {
      setError(why(cause, "The question could not be answered."));
      setText(q);
    } finally {
      setPending("");
      toEnd(120);
    }
  }

  async function cancel() {
    const now = current.current;
    if (!now || cancelling) return;
    setCancelling(true);
    try {
      const job = await api<ConversationJob>(`${jobsPath}/${now.job.id}/cancel`, { method: "POST" });
      if (current.current?.job.id === job.id) show({ ...current.current, job: keepNewer(current.current.job, job) });
    } catch (cause) {
      setCancelling(false);
      setError(why(cause, "Could not stop this request. It may already be finishing."));
    }
  }

  async function resume(item: Stalled) {
    if (!item.jobId) return send(item.question, item.requestId);
    setStalled(null);
    try {
      const job = await api<ConversationJob>(`${jobsPath}/${item.jobId}`);
      await watch({ job, events: [], question: item.question, requestId: item.requestId });
    } catch (cause) {
      setStalled({ ...item, message: why(cause, item.message) });
    }
  }

  const starters = ["What is this file about?", "Which group is the biggest?", "Find anything unusual", "What should I do next?"];

  return (
    <View style={{ flex: 1 }}>
      <ScrollView ref={scroll} contentContainerStyle={{ gap: space(5), padding: space(4), paddingBottom: space(6) }} keyboardShouldPersistTaps="handled">
        {loading && <Loading label="Opening your chat…" />}
        {!loading && turns.length === 0 && !pending && !stalled && (
          <Appear style={{ gap: space(4), marginTop: space(2) }}>
            <View style={local.window}>
              <View style={local.windowBar}>
                <View style={local.windowDot} />
                <View style={local.windowDot} />
                <View style={local.windowDot} />
                <Text style={local.windowFile} numberOfLines={1}>
                  osalytix · {source?.upload.filename ?? "your file"}
                </Text>
              </View>
              <View style={{ padding: space(5), gap: space(4) }}>
                <Kicker style={{ marginTop: 0 }}>Ask Osalytix</Kicker>
                <Text style={{ ...font.heading, fontSize: 30, lineHeight: 35, letterSpacing: -0.9, color: color.text }} accessibilityRole="header">
                  What would you like to know?
                </Text>
                <Text style={[s.muted, { fontSize: 15 }]}>
                  Ask in your own words, in any language. Every number is calculated from {source ? `"${source.datasetName}"` : "your file"}, then double-checked.
                </Text>
                <Trace steps={["Your file", "Read-only query", "Exact answer"]} />
              </View>
            </View>
            <Kicker>Ask a question</Kicker>
            <View style={s.row}>
              {starters.map((item) => (
                <Chip key={item} label={item} onPress={() => send(item)} />
              ))}
            </View>
          </Appear>
        )}
        {turns.map((turn) => (
          <TurnView key={turn.id} turn={turn} onAsk={send} busy={!!pending} workspaceId={workspaceId} threadId={threadId} source={source} />
        ))}
        {pending ? (
          <Appear style={{ gap: space(2) }}>
            <Question text={pending} />
            <Activity watched={watched} cancelling={cancelling} onCancel={cancel} />
          </Appear>
        ) : null}
        {stalled ? (
          <View style={{ gap: space(2) }}>
            {stalled.echo ? <Question text={stalled.question} /> : null}
            <Notice text={stalled.message} tone="error" />
            <View style={s.row}>
              {stalled.resumable && stalled.jobId ? <Chip label="Check this request again" onPress={() => resume(stalled)} /> : null}
              <Chip label="Ask again" onPress={() => send(stalled.question)} />
            </View>
          </View>
        ) : null}
        <ErrorText text={error} />
      </ScrollView>
      <View style={local.composer}>
        <View style={local.inputWrap}>
          <Spark busy={!!pending} />
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Ask a question…"
            placeholderTextColor={color.textMuted}
            multiline
            maxLength={500}
            style={local.input}
            accessibilityLabel="Your question"
          />
        </View>
        <Button label="Ask" onPress={() => send(text)} busy={!!pending} disabled={!text.trim()} style={{ minWidth: 72 }} />
      </View>
    </View>
  );
}

function Activity({ watched, cancelling, onCancel }: { watched: Watched | null; cancelling: boolean; onCancel: () => void }) {
  const job = watched?.job;
  const steps = activityStages(watched?.events ?? []);
  const stopping = !!job && (job.cancel_requested || job.status === "cancelling");
  return (
    <View
      style={[s.receipt, { gap: space(3), borderColor: color.sky }]}
      accessibilityLiveRegion="polite"
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: space(3) }}>
        <Spark busy />
        <View style={{ flex: 1 }}>
          <Text style={{ ...font.label, fontSize: 10.5, color: color.primaryText }}>Working on it</Text>
          <Text style={s.p}>{job ? jobHeadline(job) : "Sending your question…"}</Text>
        </View>
      </View>
      {steps.map((step) => (
        <View key={step.stage} style={{ flexDirection: "row", alignItems: "center", gap: space(3) }} accessible accessibilityLabel={`${stageLabel(step.stage)}: ${eventStatusLabel(step.status)}`}>
          <View style={[local.stageDot, { backgroundColor: step.status === "completed" ? color.teal : color.borderStrong }]} />
          <Text style={[s.muted, { flex: 1 }]}>{stageLabel(step.stage)}</Text>
          <Text style={s.meta}>{eventStatusLabel(step.status)}</Text>
        </View>
      ))}
      {job && !isTerminalJob(job) ? (
        <Button kind="ghost" label={stopping ? "Stopping…" : "Stop this request"} onPress={onCancel} busy={cancelling && !stopping} disabled={stopping} />
      ) : null}
    </View>
  );
}

function Question({ text }: { text: string }) {
  return (
    <View
      style={local.question}
      accessibilityLabel={`You asked: ${text}`}
    >
      <Gradient />
      <Text style={{ ...font.medium, color: color.onPrimary, fontSize: 15, lineHeight: 21 }}>{text}</Text>
    </View>
  );
}

function columnName(column: string, index: number, columns: string[], lineage?: Lineage) {
  if (column !== "__value" || index !== columns.length - 1) return column;
  return lineage?.metric === "*" && lineage.aggregation === "count" ? "Records" : "Calculated value";
}

function Result({ data, chartType }: { data: Numerical; chartType?: string }) {
  const columns = (data.columns ?? []).map((c, i, all) => columnName(c, i, all, data.lineage));
  const rows = data.rows ?? [];
  if (!rows.length) return null;
  const pair = data.lineage && data.lineage.aggregation !== "rows" && columns.length === 2;
  const points = pair && rows.every((r) => r[1] !== null && Number.isFinite(Number(r[1]))) ? rows.map((r) => ({ label: exact(r[0]), value: r[1] })) : null;
  return (
    <View>
      <Text style={[s.muted, { marginBottom: space(1) }]}>{data.lineage?.aggregation === "rows" ? "Here are the matching records." : "Here's the breakdown."}</Text>
      {points && points.length > 1 ? chartType === "line" ? <Trend rows={points} /> : <Bars rows={points} /> : null}
      <Table columns={columns} rows={rows} />
      {data.matched_records != null ? <Text style={[s.meta, { marginTop: space(2) }]}>{exact(data.matched_records)} matching records</Text> : null}
    </View>
  );
}

function Evidence({ lineage, title = "How this was calculated" }: { lineage: Lineage; title?: string }) {
  return (
    <Disclosure title={title}>
      <Line label="Source records checked" value={lineage.records_analyzed} />
      <Line label="Measure" value={lineage.metric === "*" ? "Rows" : lineage.metric} />
      <Line label="Calculation" value={lineage.aggregation} />
      {lineage.grouping?.length ? <Line label="Grouped by" value={lineage.grouping.join(", ")} /> : null}
      <P muted>{lineage.filters.length ? `Filters: ${lineage.filters.join("; ")}` : "All source records included."}</P>
      <Text selectable style={{ fontFamily: font.mono, fontSize: 11, lineHeight: 17, color: color.text, backgroundColor: color.surfaceSunken, borderWidth: 1, borderColor: color.border, padding: space(3), borderRadius: 10 }}>
        {lineage.sql}
      </Text>
      <P muted>Model route: {lineage.model_route ?? "Structured query"}</P>
      {(lineage.receipt?.sources ?? []).map((src) => (
        <Text key={src.revision_id} style={s.meta} selectable>
          Source {src.revision_id}
          {src.understanding_id ? ` · confirmed meaning ${src.understanding_id}` : " · profile-based reading"}
        </Text>
      ))}
      <Text style={s.meta} selectable>
        Receipt {lineage.query_id}
      </Text>
    </Disclosure>
  );
}

function FindingCard({ finding }: { finding: Finding }) {
  const bars = finding.chart.kind === "bar" && finding.chart.points.length ? finding.chart.points.map((p) => ({ label: p.x, value: p.y })) : null;
  return (
    <View style={{ gap: space(1.5), paddingVertical: space(3), borderTopWidth: 1, borderTopColor: color.border }}>
      <Text style={{ ...font.heading, fontSize: 17, color: color.text }}>{finding.title}</Text>
      <P>{finding.summary}</P>
      <Text style={s.meta}>
        {finding.strength ? `${finding.strength.charAt(0).toUpperCase()}${finding.strength.slice(1)} · ` : ""}score {finding.score} · {exact(finding.support)} rows
      </Text>
      {bars ? <Bars rows={bars} /> : null}
      <Lines items={finding.notes} />
    </View>
  );
}

function PatternView({ result, onAsk }: { result: Patterns; onAsk: (q: string) => void }) {
  if (result.target && result.numeric)
    return (
      <View style={{ gap: space(2) }}>
        <P>
          Comparing {result.target.column} = {result.target.value} with every other row.
        </P>
        <Table
          columns={["Measure", "Unit", "This group (avg)", "Others (avg)", "Difference"]}
          rows={result.numeric.map((n) => [n.column, n.unit, n.target_mean, n.other_mean, n.difference])}
        />
        <Lines items={result.limitations} />
        {result.suggestions?.length ? <View style={s.row}>{result.suggestions.map((q) => <Chip key={q} label={q} onPress={() => onAsk(q)} />)}</View> : null}
      </View>
    );
  if (result.groups)
    return (
      <View style={{ gap: space(2) }}>
        {result.reason ? <P>{result.reason}</P> : null}
        {result.pooled ? (
          <>
            <Line label="All rows · Pearson" value={result.pooled.statistics.pearson} />
            <Line label="All rows · Spearman" value={result.pooled.statistics.spearman} />
            <Line label="Complete pairs" value={result.pooled.support} />
          </>
        ) : null}
        <Table
          columns={[result.group_by ?? "Group", "Rows", "Pairs", "Status", "Pearson", "Spearman"]}
          rows={result.groups.map((g) => [g.label, g.rows, g.complete_pairs, g.status, g.statistics?.pearson ?? null, g.statistics?.spearman ?? null])}
        />
        <Lines items={[...(result.pooled?.notes ?? []), ...result.limitations]} />
      </View>
    );
  const findings = result.findings ?? [];
  const weak = result.exploratory ?? [];
  return (
    <View>
      <P>
        {result.status === "patterns_found"
          ? `${findings.length} measured pattern${findings.length === 1 ? "" : "s"} found.`
          : result.status === "no_strong_patterns"
            ? "No strong pattern found in this data."
            : "There is not enough data to measure patterns."}
      </P>
      {findings.map((f) => <FindingCard key={f.id} finding={f} />)}
      {weak.length ? <Text style={[s.meta, { marginTop: space(3) }]}>Weaker comparisons, for context only</Text> : null}
      {weak.map((f) => <FindingCard key={f.id} finding={f} />)}
      <Lines items={result.limitations} />
      <P muted>Patterns are measured associations, not causes.</P>
    </View>
  );
}

function DiagramView({ diagram }: { diagram: Diagram }) {
  const fields = diagram.nodes.filter((n) => n.kind === "field");
  return (
    <View style={{ gap: space(2) }}>
      <Text style={{ ...font.heading, fontSize: 17, color: color.text }}>{diagram.title}</Text>
      <P>{diagram.description}</P>
      {diagram.row_meaning ? <P muted>Each row: {diagram.row_meaning}</P> : null}
      <Table columns={["Field", "Role", "Unit", "Meaning"]} rows={fields.map((n) => [n.label, n.role, n.currency || n.unit || null, n.meaning || null])} />
      <Text style={s.meta}>
        Showing {diagram.shown_fields} of {diagram.total_fields} fields
      </Text>
      <Lines items={diagram.limitations} />
    </View>
  );
}

const FORMATS = [
  ["pdf", "PDF"],
  ["xlsx", "Excel"],
  ["csv", "CSV"],
  ["png", "Chart"],
] as const;
type Format = (typeof FORMATS)[number][0];

function ExportMenu({ path, chart }: { path: string; chart: boolean }) {
  const [format, setFormat] = useState<Format>("pdf");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const options = FORMATS.filter(([f]) => f !== "png" || chart);
  const notes: Record<Format, string> = {
    pdf: "The saved answer, exact tables and source evidence.",
    xlsx: "Every value is stored as text so long numbers stay exact.",
    csv: "A .zip with every returned row and the evidence file.",
    png: "A chart image of the saved result.",
  };
  async function download() {
    setBusy(true);
    setError("");
    setNote("");
    try {
      const extension = format === "csv" ? "zip" : format;
      await downloadAndShare(`${path}.${format}?chart=0`, `osalytix-answer.${extension}`, format === "csv" ? MIME.zip : MIME[format]);
      setNote("Ready. A shared copy cannot be recalled.");
    } catch (cause) {
      setError(why(cause, "This answer could not be downloaded. Please try again."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Disclosure title="Download this answer">
      <Choice label="File type" options={options} value={format} onChange={setFormat} />
      <P muted>{notes[format]}</P>
      <Button kind="secondary" label={`Download ${options.find(([f]) => f === format)?.[1]}`} onPress={download} busy={busy} />
      <Notice text={note} tone="success" />
      <ErrorText text={error} />
    </Disclosure>
  );
}

function SaveAnswer({ source, queryId }: { source: Source; queryId: string }) {
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  async function save() {
    setBusy(true);
    setNote("");
    try {
      await api(`${rootOf(source)}/saved-items`, { body: { kind: "analysis", name: "conversation result", payload: { query_id: queryId }, shared } });
      setNote(shared ? "Saved for workspace members." : "Saved privately.");
    } catch (cause) {
      setNote(why(cause, "Could not save."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Disclosure title="Save this answer">
      <Toggle label="Share with workspace members" value={shared} onChange={setShared} />
      <Button kind="secondary" label="Save answer" onPress={save} busy={busy} />
      {note ? <P muted>{note}</P> : null}
    </Disclosure>
  );
}

function TurnView({
  turn,
  onAsk,
  busy,
  workspaceId,
  threadId,
  source,
}: {
  turn: Turn;
  onAsk: (q: string) => void;
  busy: boolean;
  workspaceId: string;
  threadId: string;
  source?: Source;
}) {
  const nav = useNav();
  const a = flatten(turn.answer);
  const lineage = a?.lineage;
  const verified = !!lineage;
  const conversation = a?.guidance?.focus === "conversation";
  const main = a?.diagram
    ? "diagram"
    : a?.report
      ? "report"
      : a?.patterns
        ? "patterns"
        : a?.guidance && !conversation
          ? "guidance"
          : "text";
  const message = a?.message || turn.message || "";
  const note = verified ? reviewNote(turn.review) : "";
  const choices = turn.clarification?.choices ?? [];
  const followUps = [...(verified ? a?.presentation?.follow_ups ?? [] : []), ...(main === "guidance" ? a?.guidance?.suggestions ?? [] : [])];
  const exportable =
    !!threadId && !!a && !a.report && !conversation && ["complete", "partial"].includes(turn.status) && !!(lineage || a.guidance || a.diagram || a.patterns);
  const chart = !!(a?.diagram || (a?.patterns && (a.patterns.findings ?? a.patterns.exploratory ?? []).some((f) => f.chart.points.length)) || (a?.rows && a.columns?.length === 2));
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState("");

  function act(action: Action) {
    if (action.tool === "patterns") return onAsk(action.metric ? `Find patterns related to ${action.metric}` : "Find patterns in my data");
    if (action.tool === "forecasts") return nav.open({ mode: "analytics", tab: "forecast" });
    if (action.tool === "anomalies") return nav.open({ mode: "analytics", tab: "unusual" });
    if (action.tool === "overview") return nav.open({ mode: "analytics", tab: "insights" });
    if (action.tool === "scenarios" && source) return nav.push({ name: "scenarios", source });
    if (action.tool === "allocations" && source) return nav.push({ name: "recommendations", source });
  }
  const actions = (a?.guidance?.actions ?? []).filter((x) => ["patterns", "forecasts", "anomalies", "overview", "scenarios", "allocations"].includes(x.tool));

  return (
    <Appear style={{ gap: space(2) }}>
      <Question text={turn.question} />
      <Receipt
        title={verified ? a?.label || "Answer" : turn.kind === "ambiguous" ? "Quick question" : main === "patterns" ? "Patterns" : main === "diagram" ? "Data map" : "Osalytix"}
        kicker={verified ? lineage?.dataset_name || "Calculated from your file" : undefined}
        stamp={verified ? "Double-checked" : turn.status === "partial" ? "Partial" : undefined}
        stampTone={verified ? "field" : "saffron"}
        footer={verified ? `Checked against ${exact(lineage?.records_analyzed)} source records` : undefined}
      >
        <View style={{ gap: space(2) }}>
          {note ? <Text style={[s.meta, { color: color.success, fontWeight: "600" }]}>✓ {note}</Text> : null}
          {a?.value !== undefined ? <Figure label={a.label} value={a.value} size={38} highlight={verified} /> : null}
          {verified && lineage ? (
            <Trace
              steps={[lineage.dataset_name || "Your file", "Read-only query", `${exact(lineage.records_analyzed)} rows`]}
              style={{ marginVertical: space(1) }}
            />
          ) : null}
          {a?.narrative?.segments?.length ? (
            <>
              <Text style={local.headline}>{a.narrative.segments[0].text}</Text>
              <Bullets items={a.narrative.segments.slice(1).map((seg) => seg.text)} />
            </>
          ) : null}
          {main === "diagram" && a?.diagram ? <DiagramView diagram={a.diagram} /> : null}
          {main === "report" && a?.report ? (
            <>
              <P>{a.report.label}</P>
              <P muted>The PDF uses the saved answer and its original source evidence.</P>
              <Button
                kind="secondary"
                label="Download PDF"
                busy={reportBusy}
                onPress={async () => {
                  setReportBusy(true);
                  setReportError("");
                  try {
                    await downloadAndShare(a.report!.download_url, `osalytix-answer-${turn.id}.pdf`, MIME.pdf);
                  } catch (cause) {
                    setReportError(why(cause, "The PDF could not be downloaded."));
                  } finally {
                    setReportBusy(false);
                  }
                }}
              />
              <ErrorText text={reportError} />
            </>
          ) : null}
          {main === "patterns" && a?.patterns ? <PatternView result={a.patterns} onAsk={onAsk} /> : null}
          {(main === "text" || main === "guidance") && message
            ? message
                .split("\n")
                .filter(Boolean)
                .map((line, i) =>
                  /^\s*[-•*]\s+/.test(line) ? (
                    <Bullets key={i} items={[line.replace(/^\s*[-•*]\s+/, "")]} />
                  ) : (
                    <Text key={i} style={[s.p, line.length < 48 && !/[.?!:]$/.test(line) && local.headline]}>
                      {line}
                    </Text>
                  ),
                )
            : null}
          {turn.status === "failed" ? <ErrorText text="This question could not be answered. Try asking it another way." /> : null}
          {turn.status === "partial" ? <Notice text="Partial answer — check the limitations below." /> : null}
          {a?.citations?.length && a.coverage !== "data" ? (
            <View style={{ gap: space(2) }}>
              <Text style={s.meta}>Quoted from your documents</Text>
              {a.citations.map((c) => (
                <View key={c.chunk_id} style={{ borderLeftWidth: 3, borderLeftColor: color.sky, paddingLeft: space(3) }}>
                  <Text style={[s.p, { fontStyle: "italic" }]}>“{c.text}”</Text>
                  <Text style={s.meta}>{c.name}</Text>
                </View>
              ))}
              <Lines items={a.limitations} />
            </View>
          ) : null}
          {a?.derived ? (
            <View>
              <Text style={{ ...font.heading, fontSize: 16, color: color.text }}>{a.derived.formula}</Text>
              <Table columns={a.derived.columns} rows={a.derived.rows} />
            </View>
          ) : null}
          {a?.rows ? <Result data={a} chartType={a.presentation?.chart?.type} /> : null}
          {a?.presentation?.share_of_total?.length && a.presentation.chart?.type === "pie" ? (
            <View>
              <Text style={s.meta}>Share of total</Text>
              {a.presentation.share_of_total.map((p) => <Line key={p.label} label={p.label || "—"} value={`${p.percent}%`} />)}
            </View>
          ) : null}
          {(a?.additional_data ?? []).map((extra, i) => (
            <View key={extra.lineage?.query_id ?? i} style={{ gap: space(2), paddingTop: space(3), borderTopWidth: 1, borderTopColor: color.border }}>
              <Text style={s.meta}>Calculation {i + 2}</Text>
              <Text style={{ ...font.heading, fontSize: 17, color: color.text }}>{extra.label ?? `Calculation ${i + 2}`}</Text>
              {extra.value !== undefined ? <Figure value={extra.value} size={30} /> : null}
              <Result data={extra} />
              {extra.lineage ? <Evidence lineage={extra.lineage} title="Calculation evidence" /> : null}
            </View>
          ))}
          {main === "guidance" && a?.guidance ? (
            <Disclosure title="What this explanation is based on">
              <P muted>Selected-file profile and saved workspace definitions. Naming-based readings are tentative.</P>
              <Line label="Definition status" value={a.guidance.definition_state.replace(/_/g, " ")} />
              {(a.sources ?? []).map((src) => (
                <Text key={src.revision_id} style={s.meta} selectable>
                  Source {src.revision_id}
                  {src.understanding_id ? ` · definition ${src.understanding_id}` : ""}
                </Text>
              ))}
            </Disclosure>
          ) : null}
          {lineage ? <Evidence lineage={lineage} /> : null}
          {lineage && source ? <SaveAnswer source={source} queryId={lineage.query_id} /> : null}
          {exportable ? <ExportMenu path={`/workspaces/${workspaceId}/threads/${threadId}/turns/${turn.id}/export`} chart={chart} /> : null}
        </View>
      </Receipt>
      {choices.length > 0 && (
        <View style={s.row} accessibilityLabel="Clarify your request">
          {choices.map((c) => (
            <Chip key={c} label={c} onPress={() => onAsk(c)} disabled={busy} />
          ))}
        </View>
      )}
      {actions.length + followUps.length > 0 && (
        <View style={s.row} accessibilityLabel="Suggested next questions">
          {actions.map((x) => (
            <Chip key={x.tool} label={`${x.label} ›`} onPress={() => act(x)} disabled={busy} />
          ))}
          {followUps.slice(0, 5).map((c) => (
            <Chip key={c} label={c} onPress={() => onAsk(c)} disabled={busy} />
          ))}
        </View>
      )}
    </Appear>
  );
}

const local = themed(() =>
  StyleSheet.create({
  window: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: color.borderStrong,
    backgroundColor: color.surface,
    overflow: "hidden",
    shadowColor: color.sky,
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
  },
  windowBar: { flexDirection: "row", alignItems: "center", gap: space(2), paddingHorizontal: space(4), paddingVertical: space(3), borderBottomWidth: 1, borderBottomColor: color.border, backgroundColor: color.glow },
  windowDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: color.borderStrong },
  windowFile: { flex: 1, textAlign: "right", fontFamily: font.mono, fontSize: 11, letterSpacing: 0.6, color: color.textMuted },
  composer: { flexDirection: "row", gap: space(2), alignItems: "flex-end", padding: space(3), borderTopWidth: 1, borderTopColor: color.border, backgroundColor: color.bg },
  inputWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: space(2.5),
    minHeight: 50,
    paddingVertical: space(2.5),
    paddingHorizontal: space(2.5),
    borderRadius: 14,
    borderWidth: 1,
    borderColor: color.borderStrong,
    backgroundColor: color.surfaceSunken,
  },
  input: { flex: 1, maxHeight: 120, minHeight: 30, paddingVertical: 4, fontSize: 16, color: color.text, ...font.body },
  question: {
    alignSelf: "flex-end",
    maxWidth: "85%",
    overflow: "hidden",
    backgroundColor: color.primary,
    borderRadius: 18,
    borderBottomRightRadius: 4,
    paddingVertical: space(3),
    paddingHorizontal: space(4),
  },
  headline: { ...font.headingSemi, fontSize: 17, lineHeight: 24, letterSpacing: -0.3, color: color.text },
  stageDot: { width: 8, height: 8, borderRadius: 4 },
}),
);
