/* Use case: The phone version of the website's "Review & refine data understanding" area for one upload.
What it does: Shows the saved shared meaning with its missing details and suggested units, edits the dataset, column, measure (with required filters) and relationship definitions and saves them with the expected version, keeps the private analysis goal, lists earlier definition versions, the column map and the stored source artifacts. */

import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { api, rootOf, Source } from "../api";
import { useNav } from "../nav";
import { color, font, space } from "../theme";
import {
  Button,
  Card,
  Choice,
  Disclosure,
  ErrorText,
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
  s,
  useLoad,
  when,
  why,
} from "../ui";

type Column = {
  name: string;
  role: string;
  meaning: string;
  unit: string;
  currency: string;
  unit_column: string;
  date_meaning: string;
  timezone: string;
  missing_policy: string;
  tags: string[];
};
type Filter = { column: string; operator: string; value: string | number | boolean };
type Metric = { name: string; column: string; aggregation: string; filters: Filter[] };
type Definition = {
  domain: string;
  description: string;
  grain: string;
  sensitivity: string;
  update_mode: string;
  columns: Column[];
  metrics: Metric[];
  relationships: Relationship[];
};
type Relationship = { join_path_id: string; state: string; cardinality: string };
type PathOption = { id: string; left_name: string; left_column: string; right_name: string; right_column: string };
type Understanding = {
  revision_id: string;
  version: number;
  state: string;
  definition: Definition;
  questions: string[];
  unit_suggestions?: { column: string; unit: string; currency: string; source: string; question: string }[];
  can_edit: boolean;
  column_types: Record<string, string>;
  relationship_options: PathOption[];
  preference: { domain_hint: string; goal: string };
  history: { id: string; version: number; state: string; created_at: string }[];
};
type Historical = { version: number; definition: Definition };
type SchemaColumn = { name: string; type: string; role: string };
type Artifact = {
  reference: { kind: string; id: string };
  name: string;
  method_version: string;
  checksum: string | null;
  checksum_scope: string;
  capabilities: string[];
  availability: string;
  limitations: string[];
};

const DOMAINS = ["auto", "sales", "finance", "inventory", "hr", "marketing", "operations", "research", "agriculture", "other"];
const GRAINS = ["unknown", "record", "order", "order_item", "customer", "inventory_snapshot", "survey_response", "other"];
const ROLES = ["metric", "dimension", "identifier", "ordinal", "ignored"];
const TAGS = ["", "revenue", "sales", "cost", "amount", "quantity", "stock", "price", "headcount", "salary", "tenure", "turnover", "hires"];
const words = (v: string) => v.replace(/_/g, " ");
const AGGREGATIONS = ["sum", "avg", "count", "min", "max"];
const OPERATORS: [string, string][] = [
  ["eq", "equals"],
  ["ieq", "equals ignoring case"],
  ["ne", "does not equal"],
  ["lt", "less than"],
  ["lte", "at most"],
  ["gt", "greater than"],
  ["gte", "at least"],
];
const REVIEW_STATES: [string, string][] = [
  ["inferred", "Proposed, not approved"],
  ["confirmed", "Confirmed"],
  ["rejected", "Rejected"],
  ["needs_review", "Needs review"],
];

function ColumnMap({ root }: { root: string }) {
  const { data, error } = useLoad(() => api<{ columns: SchemaColumn[] }>(`${root}/schema`), [root]);
  if (error) return <ErrorText text="The column map could not be loaded. Reopen the file to retry." />;
  if (!data) return <Loading label="Reading the structure…" />;
  return (
    <>
      {data.columns.map((c) => (
        <Line key={c.name} label={c.name} value={`${c.type} · ${c.role}`} />
      ))}
    </>
  );
}

function Artifacts({ root }: { root: string }) {
  const { data, error } = useLoad(() => api<{ artifacts: Artifact[] }>(`${root}/artifacts`), [root]);
  if (error) return <ErrorText text={error} />;
  if (!data) return <Loading label="Loading recorded source details…" />;
  return (
    <>
      <P muted>Saved descriptions of this source. Every calculation re-checks the source before answering.</P>
      {data.artifacts.map((a) => (
        <Card key={`${a.reference.kind}:${a.reference.id}`}>
          <Text style={{ fontWeight: "700", color: color.text }}>{words(a.reference.kind)}</Text>
          <Text style={s.muted}>{a.name}</Text>
          <Text style={[s.p, { fontSize: 14 }]}>Supported: {a.capabilities.join(", ") || "None"}.</Text>
          <Text style={s.meta}>METHOD {a.method_version} · {a.availability.toUpperCase()}</Text>
          {a.checksum ? (
            <Text style={s.meta} selectable>
              {a.checksum_scope.toUpperCase()} {a.checksum}
            </Text>
          ) : null}
          {a.limitations.map((l) => (
            <Text key={l} style={s.muted}>
              {l}
            </Text>
          ))}
        </Card>
      ))}
    </>
  );
}

export function MeaningScreen({ source }: { source: Source }) {
  const nav = useNav();
  const root = rootOf(source);
  const datasetRoot = root.split("/uploads/")[0];
  const { data: context, error, reload, setData } = useLoad(() => api<Understanding>(`${root}/understanding`), [root]);
  const [definition, setDefinition] = useState<Definition | null>(null);
  const [selected, setSelected] = useState("");
  const [goal, setGoal] = useState("");
  const [historical, setHistorical] = useState<Historical | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!context) return;
    setDefinition(context.definition);
    setGoal(context.preference.goal);
    setSelected((current) => current || context.definition.columns[0]?.name || "");
  }, [context?.definition]);

  async function save(state: "confirmed" | "needs_review" | "rejected") {
    if (!context || !definition) return;
    setBusy(true);
    setFailure("");
    setMessage("");
    try {
      await api(`${root}/understanding`, {
        body: { revision_id: context.revision_id, expected_version: context.version, state, definition },
      });
      setMessage(
        state === "confirmed"
          ? "Business definitions confirmed. New analyses will use this version."
          : state === "rejected"
            ? "Definition revoked. Confirm a reviewed version to resume calculations."
            : "Saved for review. Confirm a reviewed version to resume calculations.",
      );
      reload();
    } catch (cause) {
      setFailure(why(cause, "Could not save definitions."));
    } finally {
      setBusy(false);
    }
  }

  async function saveGoal() {
    if (!context) return;
    setBusy(true);
    setFailure("");
    setMessage("");
    try {
      await api(`${datasetRoot}/preferences`, { body: { domain_hint: context.preference.domain_hint, goal } });
      setData({ ...context, preference: { ...context.preference, goal } });
      setMessage("Your private goal was saved.");
    } catch (cause) {
      setFailure(why(cause, "Could not save your goal."));
    } finally {
      setBusy(false);
    }
  }

  async function inspect(id: string) {
    setFailure("");
    try {
      setHistorical(await api<Historical>(`${datasetRoot}/understandings/${id}`));
    } catch (cause) {
      setFailure(why(cause, "Could not load this version."));
    }
  }

  const column = definition?.columns.find((c) => c.name === selected);
  const change = (changes: Partial<Column>) =>
    definition && setDefinition({ ...definition, columns: definition.columns.map((c) => (c.name === selected ? { ...c, ...changes } : c)) });
  const metricColumns = definition?.columns.filter((c) => c.role === "metric").map((c) => c.name) ?? [];
  const changeMetric = (index: number, changes: Partial<Metric>) =>
    definition && setDefinition({ ...definition, metrics: definition.metrics.map((m, i) => (i === index ? { ...m, ...changes } : m)) });
  const changeRelationship = (id: string, changes: Partial<Relationship>) => {
    if (!definition) return;
    const current = definition.relationships.find((r) => r.join_path_id === id);
    setDefinition({
      ...definition,
      relationships: [...definition.relationships.filter((r) => r.join_path_id !== id), { join_path_id: id, state: "inferred", cardinality: "many_to_one", ...current, ...changes }],
    });
  };
  const pendingUnits = (context?.unit_suggestions ?? []).filter((item) => {
    const current = definition?.columns.find((c) => c.name === item.column);
    return current && !current.unit && !current.currency && !current.unit_column;
  });
  const suggested = new Set(pendingUnits.map((u) => u.question));
  const openQuestions = (context?.questions ?? []).filter((q) => q.trim() && !suggested.has(q));
  const locked = busy || !context?.can_edit;

  return (
    <Screen kicker={`Meaning · ${source.datasetName}`} title="What your data means" onBack={nav.back}>
      <ErrorText text={error} />
      <ErrorText text={failure} />
      <Notice text={message} tone="success" />
      {!context || !definition ? (
        error ? <Button kind="secondary" label="Reload saved details" onPress={reload} /> : <Loading label="Loading data meaning…" />
      ) : (
        <>
          <Card>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontFamily: font.serif, fontSize: 20, color: color.text }}>
                {context.version ? `Version ${context.version}` : "Suggestions"}
              </Text>
              <Stamp label={words(context.state)} tone={context.state === "confirmed" ? "field" : "saffron"} />
            </View>
            <P muted>
              {context.state === "confirmed"
                ? openQuestions.length
                  ? "Your answers are saved. Complete the missing details below to use the analyses that need them."
                  : "Your saved answers are in use. Edit them only when something changes."
                : "Review what a row and each field mean. Confirmed meanings are shared with your workspace; your personal goal stays private."}
            </P>
            {context.state === "needs_review" ? <P muted>The source changed. Your earlier definitions are kept; review them against this upload.</P> : null}
          </Card>

          {context.can_edit && pendingUnits.length > 0 ? (
            <Receipt title={`Suggested units (${pendingUnits.length})`} kicker="From column names">
              {pendingUnits.map((u) => (
                <Line key={u.column} label={u.column} value={u.currency || u.unit} />
              ))}
              <P muted>Nothing is saved until you confirm.</P>
              <Button
                kind="secondary"
                label="Fill in suggested units"
                style={{ marginTop: space(3) }}
                onPress={() => {
                  const byColumn = new Map(pendingUnits.map((u) => [u.column, u]));
                  setDefinition({
                    ...definition,
                    columns: definition.columns.map((c) => {
                      const hit = byColumn.get(c.name);
                      return hit ? { ...c, unit: hit.unit, currency: hit.currency } : c;
                    }),
                  });
                  setMessage(`Suggested units filled in for ${pendingUnits.length} field${pendingUnits.length === 1 ? "" : "s"}. Review them, then confirm.`);
                }}
              />
            </Receipt>
          ) : null}

          {openQuestions.length > 0 ? (
            <Receipt title={`Missing details (${openQuestions.length})`} stamp="Open" stampTone="saffron">
              {openQuestions.map((q) => (
                <Text key={q} style={[s.p, { marginBottom: space(1.5) }]}>
                  • {q}
                </Text>
              ))}
            </Receipt>
          ) : null}

          <H>{context.state === "confirmed" ? "Edit saved definitions" : "Review business definitions"}</H>
          {!context.can_edit ? <Notice text="Only the person who added this file or a workspace admin can change shared meanings." /> : null}
          <Pick label="Business area" options={DOMAINS} value={definition.domain} onChange={(domain) => !locked && setDefinition({ ...definition, domain })} />
          <Pick label="One row represents" options={GRAINS.map(words)} value={words(definition.grain)} onChange={(v) => !locked && setDefinition({ ...definition, grain: v.replace(/ /g, "_") })} />
          <Choice
            label="Data sensitivity"
            options={[["internal", "Internal"], ["confidential", "Confidential"], ["restricted", "Restricted"]] as const}
            value={definition.sensitivity as "internal"}
            onChange={(sensitivity) => !locked && setDefinition({ ...definition, sensitivity })}
          />
          <Choice
            label="Expected update behaviour"
            options={[["snapshot", "Snapshot"], ["append", "Append"], ["replace", "Replace"]] as const}
            value={definition.update_mode as "snapshot"}
            onChange={(update_mode) => !locked && setDefinition({ ...definition, update_mode })}
          />
          <Field
            label="Dataset description"
            value={definition.description}
            editable={!locked}
            multiline
            maxLength={500}
            onChangeText={(description) => setDefinition({ ...definition, description })}
            help="Sensitivity and update behaviour describe the data. They do not change sharing or import new rows."
          />

          <Pick label="Column to review" options={definition.columns.map((c) => c.name)} value={selected} onChange={setSelected} />
          {column ? (
            <Receipt title={column.name} kicker="Column">
              <View style={{ gap: space(3) }}>
                <Pick label="Role" options={ROLES} value={column.role} onChange={(role) => !locked && change({ role })} />
                <Field label="What it means" value={column.meaning} editable={!locked} maxLength={200} onChangeText={(meaning) => change({ meaning })} />
                <Pick
                  label="Meaning category"
                  options={TAGS.map((t) => t || "none")}
                  value={column.tags[0] ?? "none"}
                  onChange={(t) => !locked && change({ tags: t === "none" ? [] : [t] })}
                />
                <Field
                  label="Unit of measurement"
                  value={column.unit}
                  editable={!locked}
                  maxLength={40}
                  autoCapitalize="none"
                  placeholder={context.unit_suggestions?.find((u) => u.column === column.name)?.unit || "e.g. kilograms"}
                  onChangeText={(unit) => change({ unit })}
                />
                <Field label="Currency code" value={column.currency} editable={!locked} maxLength={3} autoCapitalize="characters" placeholder="e.g. PKR" onChangeText={(currency) => change({ currency })} />
                <Pick
                  label="Per-row currency or unit column"
                  options={["none", ...definition.columns.map((c) => c.name)]}
                  value={column.unit_column || "none"}
                  onChange={(v) => !locked && change({ unit_column: v === "none" ? "" : v })}
                />
                <Choice
                  label="Missing values"
                  options={[["exclude", "Leave out"], ["needs_review", "Ask first"]] as const}
                  value={column.missing_policy as "exclude"}
                  onChange={(missing_policy) => !locked && change({ missing_policy })}
                />
                <Field label="Date meaning" value={column.date_meaning} editable={!locked} maxLength={100} placeholder="e.g. invoice date" onChangeText={(date_meaning) => change({ date_meaning })} />
                <Field label="Time zone" value={column.timezone} editable={!locked} maxLength={80} autoCapitalize="none" placeholder="e.g. Asia/Karachi" onChangeText={(timezone) => change({ timezone })} />
              </View>
            </Receipt>
          ) : null}

          <Disclosure title={`Measures and required filters (${definition.metrics.length})`}>
            <P muted>Define a default calculation for a numeric column. Required filters apply to every new calculation of that column. Dates and time zones are descriptive; nothing is converted.</P>
            {definition.metrics.map((metric, index) => (
              <Receipt key={index} title={metric.name || `Measure ${index + 1}`} kicker={`Measure ${index + 1}`}>
                <View style={{ gap: space(3) }}>
                  <Field label="Measure name" value={metric.name} editable={!locked} maxLength={80} onChangeText={(name) => changeMetric(index, { name })} />
                  <Pick label="Measure column" options={metricColumns} value={metric.column} onChange={(c) => !locked && changeMetric(index, { column: c })} />
                  <Pick label="Calculation" options={AGGREGATIONS} value={metric.aggregation} onChange={(aggregation) => !locked && changeMetric(index, { aggregation })} />
                  {metric.filters.map((filter, position) => {
                    const boolean = context.column_types[filter.column] === "boolean";
                    const setFilter = (changes: Partial<Filter>) =>
                      changeMetric(index, { filters: metric.filters.map((item, j) => (j === position ? { ...item, ...changes } : item)) });
                    return (
                      <Card key={position}>
                        <Pick
                          label={`Required filter ${position + 1}: column`}
                          options={definition.columns.map((c) => c.name)}
                          value={filter.column}
                          onChange={(c) => !locked && setFilter({ column: c, value: context.column_types[c] === "boolean" ? false : "" })}
                        />
                        <Pick
                          label="Condition"
                          options={OPERATORS.map(([, label]) => label)}
                          value={OPERATORS.find(([key]) => key === filter.operator)?.[1] ?? filter.operator}
                          onChange={(label) => !locked && setFilter({ operator: OPERATORS.find(([, l]) => l === label)?.[0] ?? "eq" })}
                        />
                        {boolean ? (
                          <Choice
                            label="Value"
                            options={[["true", "true"], ["false", "false"]] as const}
                            value={String(filter.value) === "true" ? "true" : "false"}
                            onChange={(v) => !locked && setFilter({ value: v === "true" })}
                          />
                        ) : (
                          <Field label="Value" value={String(filter.value)} editable={!locked} maxLength={200} onChangeText={(value) => setFilter({ value })} />
                        )}
                        <Button
                          kind="ghost"
                          label="Remove filter"
                          disabled={locked}
                          onPress={() => changeMetric(index, { filters: metric.filters.filter((_, j) => j !== position) })}
                        />
                      </Card>
                    );
                  })}
                  <Button
                    kind="secondary"
                    label="Add required filter"
                    disabled={locked || metric.filters.length >= 20 || !definition.columns.length}
                    onPress={() => {
                      const first = definition.columns[0].name;
                      changeMetric(index, { filters: [...metric.filters, { column: first, operator: "eq", value: context.column_types[first] === "boolean" ? false : "" }] });
                    }}
                  />
                  <Button
                    kind="danger"
                    label="Remove measure"
                    disabled={locked}
                    onPress={() => setDefinition({ ...definition, metrics: definition.metrics.filter((_, i) => i !== index) })}
                  />
                </View>
              </Receipt>
            ))}
            <Button
              kind="secondary"
              label="Add a measure"
              disabled={locked || definition.metrics.length >= 24 || !metricColumns.length}
              onPress={() => setDefinition({ ...definition, metrics: [...definition.metrics, { name: "", column: metricColumns[0], aggregation: "sum", filters: [] }] })}
            />
            {!metricColumns.length ? <P muted>Mark a column as a measure first.</P> : null}
          </Disclosure>

          <Disclosure title={`Dataset relationships (${context.relationship_options.length})`}>
            <P muted>Review declared relationships before using a join. The right-hand key must identify one row. Repeated keys cannot multiply a measure from the other dataset.</P>
            {!context.relationship_options.length ? <P muted>No relationships have been declared for this dataset.</P> : null}
            {context.relationship_options.map((path) => {
              const value = definition.relationships.find((item) => item.join_path_id === path.id);
              return (
                <Card key={path.id}>
                  <Text style={[s.p, { fontWeight: "700" }]}>
                    {path.left_name} ({path.left_column}) → {path.right_name} ({path.right_column})
                  </Text>
                  <Pick
                    label="Relationship review"
                    options={REVIEW_STATES.map(([, label]) => label)}
                    value={REVIEW_STATES.find(([key]) => key === (value?.state ?? "inferred"))?.[1] ?? ""}
                    onChange={(label) => !locked && changeRelationship(path.id, { state: REVIEW_STATES.find(([, l]) => l === label)?.[0] ?? "inferred" })}
                  />
                  <Choice
                    label="Rows matched from left to right"
                    options={[["many_to_one", "Many to one"], ["one_to_one", "One to one"]] as const}
                    value={(value?.cardinality ?? "many_to_one") as "many_to_one"}
                    onChange={(cardinality) => !locked && changeRelationship(path.id, { cardinality })}
                  />
                </Card>
              );
            })}
          </Disclosure>

          {context.can_edit ? (
            <View style={{ gap: space(2) }}>
              <Button label="Confirm business definitions" onPress={() => save("confirmed")} busy={busy} />
              <Button kind="secondary" label="Save for review" onPress={() => save("needs_review")} disabled={busy} />
              {context.version > 0 ? <Button kind="danger" label="Revoke definition" onPress={() => save("rejected")} disabled={busy} /> : null}
            </View>
          ) : null}

          <Disclosure title="Your private analysis goal">
            <Field label="My analysis goal" value={goal} multiline maxLength={500} onChangeText={setGoal} help="Only you see this. It guides suggestions, never numbers." />
            <Button kind="secondary" label="Save my goal" onPress={saveGoal} disabled={busy} />
          </Disclosure>

          {context.history.length ? (
            <Disclosure title={`Definition history (${context.history.length})`}>
              {context.history.map((item) => (
                <ListItem key={item.id} title={`Version ${item.version}`} hint={`${words(item.state)} · ${when(item.created_at)}`} onPress={() => inspect(item.id)} />
              ))}
              {historical ? (
                <Receipt title={`Version ${historical.version}`} kicker="Earlier definition">
                  <P>{historical.definition.description}</P>
                  <P muted>
                    {historical.definition.domain} · one row is {words(historical.definition.grain)}
                  </P>
                  {historical.definition.columns.map((c) => (
                    <Line key={c.name} label={c.name} value={[c.role, c.meaning, c.currency || c.unit].filter(Boolean).join(" · ")} />
                  ))}
                </Receipt>
              ) : null}
              <P muted>Earlier calculations keep the definition version they used.</P>
            </Disclosure>
          ) : null}

          <Disclosure title="Column map">
            <ColumnMap root={root} />
          </Disclosure>
          <Disclosure title="Source details">
            <Artifacts root={root} />
          </Disclosure>
        </>
      )}
    </Screen>
  );
}
