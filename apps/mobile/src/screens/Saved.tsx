/* Use case: The phone app's saved work library for one data file (the website's Saved work view).
What it does: Lists saved answers, questions, prompts and dashboard configurations, opens one by replaying it on the server, shows its exact result, and manages daily report subscriptions. */

import { useEffect, useState } from "react";
import { Share, Text, View } from "react-native";
import { SITE, api, rootOf, Source } from "../api";
import { useNav } from "../nav";
import { Sheet } from "./Studies";
import { color, space } from "../theme";
import { Bars, Button, Chip, Disclosure, Empty, Figure, Lines, ListItem, Loading, Notice, P, Receipt, Screen, Stamp, Table, Toggle, exact, s, when, why } from "../ui";

type Item = { id: string; name: string; kind: string; shared: boolean; description?: string; created_at?: string; owner_id?: string };
type Schedule = { id: string; item_id: string; enabled: boolean };
export type SavedAnswer = {
  kind?: string;
  value?: unknown;
  label?: string;
  columns?: string[];
  rows?: unknown[][];
  records_analyzed?: number;
  matched_records?: number | null;
  lineage?: { query_id: string; metric?: string; aggregation?: string };
  metric?: string;
  dimension?: string;
  message?: string;
  data?: SavedAnswer | null;
  cards?: SavedAnswer[];
  trend?: SavedAnswer | null;
  breakdown?: SavedAnswer | null;
  citations?: { document_id: string; chunk_id: string; name: string; text: string }[];
  coverage?: string;
  limitations?: string[];
  guidance?: { columns: string[]; definition_state: string };
  sources?: { revision_id: string; understanding_id?: string | null }[];
};

const KINDS = [
  ["all", "All"],
  ["analysis", "Answers"],
  ["question", "Questions"],
  ["prompt", "Prompts"],
  ["dashboard", "Dashboards"],
] as const;

function calculated(value: SavedAnswer): boolean {
  return Boolean(
    value.lineage?.query_id ||
      (value.data && calculated(value.data)) ||
      value.cards?.some(calculated) ||
      (value.trend && calculated(value.trend)) ||
      (value.breakdown && calculated(value.breakdown)),
  );
}

export function AnswerBody({ value, title }: { value: SavedAnswer; title: string }) {
  const aggregation = value.lineage?.aggregation;
  const metric = value.lineage?.metric;
  const columns = value.columns?.map((column, index) =>
    column === "__value" && index === value.columns!.length - 1 && metric && aggregation && aggregation !== "rows"
      ? `${aggregation[0].toUpperCase()}${aggregation.slice(1)} of ${metric}`
      : column,
  );
  const single = value.rows && value.columns && value.rows.length === 1 && value.columns.length === 1;
  const chart =
    value.rows && value.columns?.length === 2 && aggregation !== "rows" && value.rows.length > 1 && value.rows.every((r) => Number.isFinite(Number(r[1])))
      ? value.rows.map((r) => ({ label: String(r[0]), value: r[1] }))
      : null;
  return (
    <View style={{ gap: space(2) }}>
      {value.message?.split(/\n\s*\n/).map((paragraph, i) => <P key={i}>{paragraph}</P>)}
      {value.guidance ? (
        <P muted>
          Definition status: {value.guidance.definition_state.replace(/_/g, " ")}. Naming-based interpretations are tentative.
          {value.guidance.columns.length ? ` Columns discussed: ${value.guidance.columns.join(", ")}.` : ""}
        </P>
      ) : null}
      {value.value !== undefined ? <Figure label={value.label ?? title} value={value.value === null ? "No matching value" : value.value} /> : null}
      {single ? <Figure label={metric ?? value.columns![0]} value={value.rows![0][0] ?? "No matching value"} /> : null}
      {!single && value.rows && columns ? (
        <>
          {chart ? <Bars rows={chart} /> : null}
          <Table columns={columns} rows={value.rows} />
        </>
      ) : null}
      {value.data ? <AnswerBody value={value.data} title={title} /> : null}
      {value.cards?.map((card, i) => (
        <Receipt key={card.lineage?.query_id ?? i} title={card.metric ?? "Dashboard measure"}>
          <AnswerBody value={card} title={card.metric ?? "Dashboard measure"} />
        </Receipt>
      ))}
      {value.trend ? <AnswerBody value={value.trend} title={`${value.trend.dimension ?? "Observed"} trend`} /> : null}
      {value.breakdown ? <AnswerBody value={value.breakdown} title={`${value.breakdown.dimension ?? "Category"} breakdown`} /> : null}
      {value.citations?.map((c, i) => (
        <View key={c.chunk_id ?? i} style={{ borderLeftWidth: 3, borderLeftColor: color.primary, paddingLeft: space(3) }}>
          <Text style={s.label}>{c.name}</Text>
          <P muted>{c.text}</P>
        </View>
      ))}
      <Lines items={value.citations ? value.limitations : undefined} />
      {value.lineage ? (
        <Text style={s.meta}>
          Receipt {value.lineage.query_id}
          {value.records_analyzed !== undefined ? ` · ${exact(value.records_analyzed)} source records` : ""}
        </Text>
      ) : null}
    </View>
  );
}

export function SavedScreen({ source }: { source: Source }) {
  const nav = useNav();
  const root = rootOf(source);
  const workspacePath = `/workspaces/${source.workspaceId}`;
  const [items, setItems] = useState<Item[] | null>(null);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>("all");
  const [result, setResult] = useState<{ item: Item; answer: SavedAnswer } | null>(null);
  const [opening, setOpening] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const loadItems = () =>
    api<Item[]>(`${root}/saved-items`)
      .then(setItems)
      .catch((e) => {
        setError(why(e, "Could not load saved work."));
        setItems([]);
      });
  const loadSchedules = () =>
    api<Schedule[]>(`${workspacePath}/report-schedules`)
      .then(setSchedules)
      .catch(() => undefined);

  useEffect(() => {
    loadItems();
    loadSchedules();
  }, [root]);

  async function open(item: Item) {
    setOpening(item.id);
    setError("");
    setNote("");
    setResult(null);
    try {
      setResult({ item, answer: await api<SavedAnswer>(`${workspacePath}/saved-items/${item.id}/run`, { method: "POST", body: {} }) });
    } catch (cause) {
      setError(why(cause, "Could not open saved item."));
    } finally {
      setOpening("");
    }
  }

  async function act(task: () => Promise<unknown>, done: string) {
    setError("");
    setNote("");
    try {
      await task();
      setNote(done);
    } catch (cause) {
      setError(why(cause, "That did not work."));
    }
  }

  const visible = (items ?? []).filter((i) => kind === "all" || i.kind === kind);
  const subscribed = (id: string) => schedules.find((x) => x.item_id === id && x.enabled);

  return (
    <Screen kicker="Your answer library" title="Saved work" onBack={nav.back}>
      <P muted>
        Return to useful answers, questions and dashboard configurations for {source.datasetName}. Saved answers replay their original evidence; questions and dashboards use the current data.
      </P>
      <View style={s.row}>
        {KINDS.map(([key, label]) => (
          <Chip key={key} label={label} active={kind === key} onPress={() => setKind(key)} />
        ))}
      </View>
      <Notice text={error} tone="error" />
      <Notice text={note} tone="success" />
      {opening ? <Loading label="Opening saved work and checking access…" /> : null}
      <Sheet title={result?.item.name ?? "Saved work"} open={!!result} onClose={() => setResult(null)}>
      {result ? (
        <Receipt
          kicker={result.item.kind === "analysis" ? "Saved answer" : "Saved " + result.item.kind}
          title={result.item.name}
          stamp={calculated(result.answer) ? "Double-checked" : undefined}
          footer={calculated(result.answer) ? (result.item.kind === "analysis" ? "Original evidence replayed" : "Calculated from the current data") : "Response for the selected data"}
        >
          <AnswerBody value={result.answer} title={result.item.name} />
        </Receipt>
      ) : null}
      </Sheet>
      {items === null ? (
        <Loading label="Loading your saved work…" />
      ) : !items.length ? (
        <Empty title="Nothing saved yet." text="Save an answer, question or dashboard view while exploring. It appears here with its sharing status." />
      ) : !visible.length ? (
        <P muted>No saved work of this type.</P>
      ) : (
        <View>
          {visible.map((item) => {
            const schedule = subscribed(item.id);
            return (
              <View key={item.id}>
                <ListItem
                  title={item.name}
                  hint={item.description || (item.kind === "analysis" ? "A saved calculation with its original source evidence." : "A saved configuration to run on the current data.")}
                  meta={`${item.kind === "analysis" ? "Answer" : `${item.kind[0].toUpperCase()}${item.kind.slice(1)}`} · ${item.shared ? "workspace" : "private"}${item.created_at ? " · " + when(item.created_at) : ""}`}
                  onPress={opening ? undefined : () => open(item)}
                />
                <View style={[s.row, { paddingVertical: space(2) }]}>
                  {item.kind === "analysis" && !schedule ? (
                    <Chip
                      label="Email me daily"
                      onPress={() =>
                        act(async () => {
                          await api(`${workspacePath}/report-schedules`, { body: { item_id: item.id, interval_hours: 24 } });
                          await loadSchedules();
                        }, "Daily report subscribed.")
                      }
                    />
                  ) : null}
                  {schedule ? (
                    <>
                      <Stamp label="Daily report" />
                      <Chip
                        label="Unsubscribe"
                        onPress={() =>
                          act(async () => {
                            await api(`${workspacePath}/report-schedules/${schedule.id}`, { method: "DELETE" });
                            await loadSchedules();
                          }, "Report unsubscribed.")
                        }
                      />
                    </>
                  ) : null}
                  {item.shared ? (
                    <Chip
                      label="Share link"
                      onPress={() => Share.share({ message: `${SITE}/workspace?workspace=${source.workspaceId}&saved=${item.id}` }).catch(() => undefined)}
                    />
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      )}
      {schedules.some((x) => x.enabled && !(items ?? []).some((i) => i.id === x.item_id)) ? (
        <Disclosure title="Reports for other files">
          {schedules
            .filter((x) => x.enabled && !(items ?? []).some((i) => i.id === x.item_id))
            .map((x) => (
              <ListItem
                key={x.id}
                title="Daily report"
                hint="Subscribed for a saved answer on another file."
                right={
                  <Chip
                    label="Unsubscribe"
                    onPress={() =>
                      act(async () => {
                        await api(`${workspacePath}/report-schedules/${x.id}`, { method: "DELETE" });
                        await loadSchedules();
                      }, "Report unsubscribed.")
                    }
                  />
                }
              />
            ))}
        </Disclosure>
      ) : null}
    </Screen>
  );
}

export function SaveControl({ root, kind, payload, name }: { root: string; kind: string; payload: object; name: string }) {
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function save() {
    setBusy(true);
    setMessage("");
    try {
      await api(`${root}/saved-items`, { body: { kind, name: name.slice(0, 100), payload, shared } });
      setMessage(shared ? "Saved for workspace members." : "Saved privately.");
    } catch (cause) {
      setMessage(why(cause, "Could not save."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: space(2) }}>
      <Toggle label={`Share ${name} with workspace members`} value={shared} onChange={setShared} />
      <Button kind="secondary" label={`Save ${name}`} onPress={save} busy={busy} />
      {message ? <P muted>{message}</P> : null}
    </View>
  );
}
