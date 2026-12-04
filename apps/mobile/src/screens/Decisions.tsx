/* Use case: The website's larger decision tools on the phone: larger resource allocation, inventory reorder plans, prediction model recipes and price/quantity/cost what-ifs.
What it does: Collects each tool's declared inputs and explicit confirmations, saves private runs through /decision-analysis, reopens them, records reviews where the website does and downloads results, showing only the server's exact values. */

import { ReactNode, useEffect, useState } from "react";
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
  s,
  when,
  why,
} from "../ui";
import { ExportActions } from "./Forecasts";

type Tool = "large" | "reorder" | "prediction" | "source";
type Metric = { name: string; unit: string };
type Options = {
  state: string;
  revision_id: string;
  understanding_id: string;
  metrics: Metric[];
  entities: string[];
  large_allocations?: { available: boolean; maximum_actions: number; maximum_resources: number };
  inventory_reorder?: { dates: string[]; items: string[]; service_levels: string[]; maximum_items: number };
  prediction_models?: {
    state: string;
    available: boolean;
    targets: { name: string; task: "classification" | "regression" }[];
    inputs: { name: string; kind: string; excluded_reason: string | null }[];
    maximum_inputs: number;
    maximum_rows: number;
    holdout_percent: number;
  };
  source_scenarios?: { grain: string | null; columns: { name: string; unit: string; currency: string }[] };
};
type RunSummary = { id: string; name: string; kind: string; created_at: string; method_version?: string };
type Body = {
  current: boolean;
  review_version: number;
  decision_status?: string;
  approval_effective?: boolean;
  reviews?: { id: string; sequence: number; status: string; note: string; created_at: string }[];
  run: RunSummary & { request: any; result: any; evidence: { query_id: string; units: Record<string, string>; result_checksum: string } };
};

const TOOLS: [Tool, string][] = [
  ["large", "Larger allocation"],
  ["reorder", "Reorder plan"],
  ["prediction", "Prediction model"],
  ["source", "Price & cost what-if"],
];
const LARGE = ["cp-sat-integer-allocation-v1", "cp-sat-capacity-sensitivity-v2", "cp-sat-scheduled-allocation-v1"];
const SOURCE = ["source-unit-economics-v1", "source-unit-economics-constrained-v2"];
const keep: Record<Tool, (r: RunSummary) => boolean> = {
  large: (r) => LARGE.includes(r.method_version ?? ""),
  reorder: (r) => r.method_version === "inventory-reorder-v1",
  prediction: (r) => r.method_version === "prediction-model-v1",
  source: (r) => r.kind === "scenario_comparison" && SOURCE.includes(r.method_version ?? ""),
};
const LEVEL_LABEL: Record<string, string> = { "0.90": "90%", "0.95": "95%", "0.975": "97.5%", "0.99": "99%" };
const DRIVERS = ["price", "quantity", "variable_cost", "fixed_cost"] as const;
type Driver = (typeof DRIVERS)[number];
const DRIVER_LABEL: Record<Driver, string> = { price: "Price", quantity: "Quantity", variable_cost: "Variable cost per unit", fixed_cost: "Included fixed cost" };
const AMOUNTS = ["quantity", "revenue", "variable_cost", "fixed_cost", "total_cost", "contribution", "remaining", "margin_percent"] as const;
type Amount = (typeof AMOUNTS)[number];
const AMOUNT_LABEL: Record<Amount, string> = {
  quantity: "Quantity",
  revenue: "Sales",
  variable_cost: "Variable costs",
  fixed_cost: "Included fixed costs",
  total_cost: "Total included costs",
  contribution: "Contribution before fixed costs",
  remaining: "Remaining after included costs",
  margin_percent: "Margin on selected costs",
};
const words = (v: string) => v.replace(/_/g, " ");
const list = (v: string) => v.split(",").map((x) => x.trim());

function PickPairs<T extends string>({ label, options, value, onChange }: { label: string; options: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <Pick
      label={label}
      options={options.map(([, t]) => t)}
      value={options.find(([k]) => k === value)?.[1] ?? ""}
      onChange={(t) => {
        const found = options.find(([, x]) => x === t);
        if (found) onChange(found[0]);
      }}
    />
  );
}

function Rows<T>({ title, items, setItems, blank, max, render }: { title: string; items: T[]; setItems: (v: T[]) => void; blank: () => T; max: number; render: (item: T, set: (patch: Partial<T>) => void, index: number) => ReactNode }) {
  return (
    <View style={{ gap: space(3) }}>
      {items.map((item, i) => (
        <Card key={i}>
          {render(item, (patch) => setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x))), i)}
          <Button kind="ghost" label={`Remove ${title.toLowerCase()} ${i + 1}`} onPress={() => setItems(items.filter((_, j) => j !== i))} />
        </Card>
      ))}
      <Button kind="secondary" label={`Add ${title.toLowerCase()}`} disabled={items.length >= max} onPress={() => setItems([...items, blank()])} />
    </View>
  );
}

function DecisionReview({ body, statuses, pending, onReview }: { body: Body; statuses: [string, string][]; pending: boolean; onReview: (status: string, note: string) => Promise<boolean> }) {
  const [note, setNote] = useState("");
  const feasible = body.run.result.status === "feasible";
  return (
    <View style={{ gap: space(3) }}>
      <Text style={s.label}>Review this recommendation</Text>
      <P muted>
        Review: {body.decision_status ?? "pending"}. {body.approval_effective ? "Approval applies to the current source." : "No effective current approval."}
      </P>
      <Field label="Reason for your review" value={note} onChangeText={setNote} multiline maxLength={1000} />
      {statuses.map(([status, label]) => (
        <Button
          key={status}
          kind={status === "approved" ? "primary" : "secondary"}
          label={label}
          busy={pending}
          disabled={!note.trim() || (status === "approved" && (!body.current || !feasible))}
          onPress={async () => {
            if (await onReview(status, note.trim())) setNote("");
          }}
        />
      ))}
      <P muted>Approval records your decision. It never spends money, places an order or calls another system.</P>
      {body.reviews?.length ? (
        <Disclosure title={`Review history (${body.reviews.length})`}>
          {body.reviews.map((r) => (
            <Line key={r.id} label={`${r.sequence}. ${words(r.status)} · ${r.note}`} value={when(r.created_at)} />
          ))}
        </Disclosure>
      ) : null}
    </View>
  );
}

function Evidence({ body, items }: { body: Body; items: string[] }) {
  return (
    <Disclosure title="Assumptions, limits and source evidence">
      <Lines items={items} />
      <Line label="Query receipt" value={body.run.evidence.query_id} />
      <Line label="Result checksum" value={body.run.evidence.result_checksum} />
    </Disclosure>
  );
}

function LargeResult({ body }: { body: Body }) {
  const r = body.run.result;
  const units = body.run.evidence.units;
  const benefitUnit = units[body.run.request.benefit_column] ?? "";
  const costUnit = units[body.run.request.cost_column] ?? "";
  const title: Record<string, string> = {
    optimal: "Best declared benefit proved",
    feasible: "Usable selection · best benefit not proved",
    infeasible: "No selection meets every declared limit",
    unknown: "Search ended without a usable answer",
  };
  return (
    <>
      <Notice text={`${title[r.solver_status] ?? r.solver_status}. ${r.reason ?? ""}`} />
      <Line label={`Conditional benefit (${benefitUnit})`} value={r.benefit ?? "No selection"} strong />
      <Line label={`Cost (${costUnit})`} value={r.cost ?? "No selection"} />
      <Line label="Do-nothing baseline" value={r.baseline.feasible ? "Feasible · benefit 0" : "Fails required minimum quantities"} />
      {(r.infeasibility ?? []).map((reason: any, i: number) => (
        <P key={i} muted>
          {reason.proof}
        </P>
      ))}
      {r.verification ? (
        <P muted>
          Independent check: {Object.entries(r.verification).map(([k, v]) => `${words(k)} ${v}`).join(" · ")}.
        </P>
      ) : null}
      <Table columns={["Resource", "Unit", "Available", "Used", "Remaining"]} rows={r.resources.map((x: any) => [x.column, units[x.column], x.capacity, x.used ?? "No selection", x.unused ?? "No selection"])} />
      {r.schedule ? (
        <Table
          columns={["Period", "Actions that start", `Budget (${costUnit})`, "Used", "Remaining"]}
          rows={r.schedule.periods.map((p: any) => [
            `Period ${p.period}`,
            r.allocations.filter((a: any) => a.period === p.period).map((a: any) => `${a.candidate} × ${a.quantity}`).join(", ") || "Nothing starts",
            p.budget,
            p.used ?? "No selection",
            p.unused ?? "No selection",
          ])}
        />
      ) : null}
      {r.allocations.length ? (
        <Table
          columns={["Action", `Benefit (${benefitUnit})`, "Quantity", "Cost", "Minimum", "Maximum"]}
          rows={r.allocations.map((a: any) => [a.candidate, a.benefit, a.quantity, a.cost, a.minimum, a.maximum])}
        />
      ) : null}
      {r.capacity_sensitivity ? (
        <>
          <Text style={[s.label, { marginTop: space(3) }]}>What changes with another capacity?</Text>
          <P muted>
            Original {r.capacity_sensitivity.column}: {r.capacity_sensitivity.baseline_capacity} {r.capacity_sensitivity.unit}. Missing benefit means no usable selection, never zero. Approval applies only to the original model.
          </P>
          <Table
            columns={[`Capacity (${r.capacity_sensitivity.unit})`, `Benefit (${benefitUnit})`, "Status", "Cost", "Benefit difference", "Cost difference"]}
            rows={r.capacity_sensitivity.variants.map((v: any) => [v.capacity, v.result.benefit, v.result.solver_status, v.result.cost, v.difference?.benefit ?? null, v.difference?.cost ?? null])}
          />
        </>
      ) : null}
      <Evidence
        body={body}
        items={[
          ...r.assumptions,
          ...r.limitations,
          ...(r.selection_rules?.prerequisites ?? []).map((p: any) => `${p.candidate} requires ${p.requires}.`),
          ...(r.selection_rules?.exclusions ?? []).map((p: any) => `${p.first} cannot go with ${p.second}.`),
        ]}
      />
    </>
  );
}

function ReorderResult({ body }: { body: Body }) {
  const r = body.run.result;
  return (
    <>
      <P muted>
        History {r.history.start} to {r.history.end} ({r.history.calendar_days} days).
      </P>
      <P>{r.reason}</P>
      <Line label="Items to order" value={r.items_to_order} strong />
      {r.cost !== null ? <Line label="Total cost" value={r.cost} /> : null}
      {r.budget !== null ? <Line label="Budget" value={r.budget} /> : null}
      {r.unused_budget !== null ? <Line label="Unused budget" value={r.unused_budget} /> : null}
      <Table
        columns={["Priority", "Item", "Stock", "Reorder point", "Days of cover", "Avg daily demand", "Safety stock", "Target level", "Needed", "Order", "Cost"]}
        rows={r.allocations.map((a: any) => [a.rank, a.candidate, a.stock, a.reorder_point, a.days_of_cover ?? "No demand", a.mean_daily_demand, a.safety_stock, a.target_level, a.recommended_quantity, a.quantity, a.cost ?? "—"])}
      />
      <Evidence body={body} items={[...r.assumptions, ...r.limitations, ...Object.entries(r.verification ?? {}).map(([k, v]) => `${words(k)}: ${v}`)]} />
    </>
  );
}

function PredictionResult({ body }: { body: Body }) {
  const r = body.run.result;
  const good = r.verdict.status === "beats_guess";
  const rows =
    r.task === "classification"
      ? [
          ["AUC (0.50 = guessing)", r.metrics.auc, r.baseline.auc],
          ["Accuracy on held-back rows", r.metrics.accuracy, r.baseline.accuracy],
        ]
      : [
          ["Average error (MAE)", r.metrics.mae, r.baseline.mae],
          ["R² (1 = perfect, 0 = average)", r.metrics.r2, r.baseline.r2],
        ];
  return (
    <>
      <Notice text={`${good ? "Useful: " : "Don't use it: "}${r.verdict.text}`} tone={good ? "success" : "info"} />
      {r.warnings.map((w: string) => (
        <P key={w}>Check: {w}</P>
      ))}
      <P muted>Scores on {r.coverage.holdout_rows} held-back rows</P>
      <Table columns={["Measure", "This model", "Simple guess"]} rows={rows} />
      {r.details.map((d: string) => (
        <P key={d}>{d}</P>
      ))}
      <Text style={[s.label, { marginTop: space(3) }]}>Inputs most associated with the outcome</Text>
      <P muted>Associations in your data, not causes. Changing an input will not necessarily change the outcome.</P>
      <Table
        columns={["Input", "Weight", "Direction", "Meaning"]}
        rows={r.weights.map((w: any) => [w.level === null ? w.input : `${w.input} = ${w.level}`, w.weight, w.direction, w.label])}
      />
      <Disclosure title="How this was built">
        <Line label="Rows used" value={r.coverage.used_rows} />
        <Line label="Training rows" value={r.coverage.training_rows} />
        <Line label="Held-back rows" value={r.coverage.holdout_rows} />
        <P muted>
          Method: {r.method.name}. {r.method.inputs} Split: {r.method.split}
        </P>
        {r.coverage.missing_target_rows > 0 ? <P muted>{r.coverage.missing_target_rows} rows without a recorded target were left out.</P> : null}
        <P muted>Inputs used: {r.inputs.join(", ")}.</P>
        {r.exclusions.map((e: any) => (
          <P key={e.column} muted>
            {e.column}: {e.reason}
          </P>
        ))}
      </Disclosure>
      <Evidence body={body} items={r.limitations} />
    </>
  );
}

function SourceResult({ body }: { body: Body }) {
  const r = body.run.result;
  const currency = body.run.evidence.units[body.run.request.sales_column] ?? "";
  const quantityUnit = body.run.evidence.units[body.run.request.quantity_column] ?? "";
  const unit = (f: Amount) => (f === "quantity" ? quantityUnit : f === "margin_percent" ? "%" : currency);
  const columns = [{ name: "Source baseline", values: r.baseline }, ...r.alternatives.map((a: any) => ({ name: a.name, values: a.result }))];
  const checks = [
    { name: "Source baseline", checks: r.baseline_constraints ?? [] },
    ...r.alternatives.map((a: any) => ({ name: a.name, checks: a.constraints ?? [] })),
    ...(r.sensitivity?.points.map((p: any) => ({ name: `Sensitivity ${p.percent_change}%`, checks: p.constraints ?? [] })) ?? []),
  ];
  return (
    <>
      <P muted>{r.sample_count} complete matched rows. These amounts include only your selected costs. No customer response or future demand was predicted.</P>
      {(["revenue", "total_cost", "remaining"] as const).map((f) => (
        <Line key={f} label={`${AMOUNT_LABEL[f]} (${currency})`} value={r.baseline[f]} />
      ))}
      <Text style={[s.label, { marginTop: space(3) }]}>Every calculated amount</Text>
      <Table
        columns={["Measure", "Unit", ...columns.map((c: any) => c.name)]}
        rows={AMOUNTS.map((f) => [AMOUNT_LABEL[f], unit(f), ...columns.map((c: any) => c.values[f] ?? "Unavailable")])}
      />
      {r.alternatives.map((a: any) => (
        <P key={a.name} muted>
          {a.name}: {a.difference.remaining} {currency} remaining versus the source baseline.
        </P>
      ))}
      {r.constraints ? (
        <>
          <Text style={[s.label, { marginTop: space(3) }]}>Which outcomes meet your limits?</Text>
          <Table
            columns={["Outcome", "Amount", "Boundary", "Threshold", "Unit", "Actual", "Check"]}
            rows={checks.flatMap((c: any) => c.checks.map((k: any) => [c.name, AMOUNT_LABEL[k.field as Amount], k.operator, k.value, k.unit, k.actual, k.status]))}
          />
        </>
      ) : null}
      {r.sensitivity ? (
        <>
          <Text style={[s.label, { marginTop: space(3) }]}>Only {DRIVER_LABEL[r.sensitivity.driver as Driver].toLowerCase()} changes</Text>
          <P muted>Each point starts from the original source; every other change is zero. Not a probability or confidence interval.</P>
          <Table columns={["Change (%)", ...AMOUNTS.map((f) => `${AMOUNT_LABEL[f]} (${unit(f)})`)]} rows={r.sensitivity.points.map((p: any) => [p.percent_change, ...AMOUNTS.map((f) => p.result[f] ?? "Unavailable")])} />
        </>
      ) : null}
      {r.simulation ? (
        <>
          <Text style={[s.label, { marginTop: space(3) }]}>Simulation under your stated ranges</Text>
          <P muted>
            {r.simulation.label} {r.simulation.draws} draws · seed {r.simulation.seed}. P10 means one draw in ten was lower.
          </P>
          {r.simulation.target_probability ? (
            <P>
              {r.simulation.target_probability.share} of draws had {AMOUNT_LABEL[r.simulation.target_probability.field as Amount].toLowerCase()} {r.simulation.target_probability.direction} {r.simulation.target_probability.value}{" "}
              {unit(r.simulation.target_probability.field)} ({r.simulation.target_probability.draws_beating} draws; simulation error ± {r.simulation.target_probability.monte_carlo_standard_error}).
            </P>
          ) : null}
          <Table
            columns={["Measure", "Unit", "P10", "P50", "P90"]}
            rows={AMOUNTS.map((f) => {
              const row = r.simulation.percentiles[f];
              return [AMOUNT_LABEL[f], unit(f), row?.p10 ?? "Unavailable", row?.p50 ?? "Unavailable", row?.p90 ?? "Unavailable"];
            })}
          />
        </>
      ) : null}
      {r.warnings.map((w: string) => (
        <Notice key={w} text={w} />
      ))}
      <Evidence
        body={body}
        items={[
          ...r.alternatives.map((a: any) => `${a.name}: ${DRIVERS.map((d) => `${DRIVER_LABEL[d]} ${a.assumptions[d]}%`).join("; ")}`),
          ...r.assumptions,
          ...r.limitations,
          ...(r.simulation ? [...r.simulation.assumptions, ...r.simulation.limitations] : []),
        ]}
      />
    </>
  );
}

type Rule = { kind: "requires" | "excludes"; first: string; second: string };
type Bound = { candidate: string; minimum: string; maximum: string };
type Item = { item: string; stock: string; reorder_point: string; lead_time_days: string; unit_cost: string };
type Alternative = { name: string } & Record<Driver, string>;
type Limit = { field: Amount; operator: "minimum" | "maximum"; value: string };
type Range = { low: string; likely: string; high: string };
const REORDER_INPUTS = ["stock", "reorder_point", "lead_time_days", "unit_cost"] as const;
type ReorderInput = (typeof REORDER_INPUTS)[number];
const REORDER_LABEL: Record<ReorderInput, string> = { stock: "Stock on hand", reorder_point: "Reorder point", lead_time_days: "Lead time (days)", unit_cost: "Unit cost" };
const REORDER_KEY: Record<ReorderInput, string> = { stock: "stock_column", reorder_point: "reorder_point_column", lead_time_days: "lead_time_column", unit_cost: "unit_cost_column" };
const blankAlt = (i: number): Alternative => ({ name: `Alternative ${i}`, price: "0", quantity: "0", variable_cost: "0", fixed_cost: "0" });
const blankRanges = (): Record<Driver, Range> => ({ price: { low: "", likely: "", high: "" }, quantity: { low: "", likely: "", high: "" }, variable_cost: { low: "", likely: "", high: "" }, fixed_cost: { low: "", likely: "", high: "" } });

export function DecisionsScreen({ source }: { source: Source }) {
  const nav = useNav();
  const root = rootOf(source);
  const datasetRoot = `/workspaces/${source.workspaceId}/datasets/${source.datasetId}`;
  const runsRoot = `${datasetRoot}/decision-analysis`;
  const [tool, setTool] = useState<Tool>("large");
  const [options, setOptions] = useState<Options | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [selected, setSelected] = useState<Body | null>(null);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [name, setName] = useState("");
  const [filter, setFilter] = useState("");
  const [filterValue, setFilterValue] = useState("");

  const [entity, setEntity] = useState("");
  const [cost, setCost] = useState("");
  const [benefit, setBenefit] = useState("");
  const [budget, setBudget] = useState("");
  const [maximum, setMaximum] = useState("1");
  const [resources, setResources] = useState<{ column: string; capacity: string }[]>([]);
  const [compare, setCompare] = useState(false);
  const [capacityColumn, setCapacityColumn] = useState("");
  const [capacityLevels, setCapacityLevels] = useState("");
  const [bounds, setBounds] = useState<Bound[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [scheduled, setScheduled] = useState(false);
  const [periodBudgets, setPeriodBudgets] = useState(["", ""]);
  const [ordering, setOrdering] = useState<{ candidate: string; after: string }[]>([]);

  const [dateColumn, setDateColumn] = useState("");
  const [itemColumn, setItemColumn] = useState("");
  const [demandColumn, setDemandColumn] = useState("");
  const [fromColumn, setFromColumn] = useState<Partial<Record<ReorderInput, string>>>({});
  const [items, setItems] = useState<Item[]>([]);
  const [defaultLead, setDefaultLead] = useState("");
  const [level, setLevel] = useState("0.95");

  const [target, setTarget] = useState("");
  const [inputs, setInputs] = useState<string[]>([]);

  const [basis, setBasis] = useState<"per_unit" | "row_totals">("per_unit");
  const [quantity, setQuantity] = useState("");
  const [sales, setSales] = useState("");
  const [variable, setVariable] = useState("");
  const [fixed, setFixed] = useState("");
  const [inherited, setInherited] = useState<object[] | null>(null);
  const [alternatives, setAlternatives] = useState<Alternative[]>([blankAlt(1)]);
  const [sensitivity, setSensitivity] = useState(false);
  const [driver, setDriver] = useState<Driver>("price");
  const [levels, setLevels] = useState("-10, 0, 10");
  const [simulate, setSimulate] = useState(false);
  const [ranges, setRanges] = useState(blankRanges);
  const [seed, setSeed] = useState("20261024");
  const [targetField, setTargetField] = useState<Amount>("remaining");
  const [targetDirection, setTargetDirection] = useState<"above" | "below">("above");
  const [targetValue, setTargetValue] = useState("");
  const [limits, setLimits] = useState<Limit[]>([]);
  const [parent, setParent] = useState<string | null>(null);
  const [rowConfirmed, setRowConfirmed] = useState(false);

  const load = () =>
    Promise.all([api<Options>(`${root}/decision-analysis/options`), api<RunSummary[]>(runsRoot)]).then(([o, r]) => {
      setOptions(o);
      setRuns(r);
    });
  useEffect(() => {
    load().catch((c) => setError(why(c, "Could not load analysis options.")));
  }, [root]);

  async function work(label: string, action: () => Promise<void>) {
    if (pending) return false;
    setPending(label);
    setError("");
    setMessage("");
    try {
      await action();
      return true;
    } catch (cause) {
      setError(why(cause, "This analysis could not complete."));
      return false;
    } finally {
      setPending("");
    }
  }

  const metrics = options?.metrics ?? [];
  const unitOf = (n: string) => metrics.find((m) => m.name === n)?.unit ?? "";
  const entityName = entity || options?.entities[0] || "";
  const costName = cost || metrics[0]?.name || "";
  const benefitName = benefit || metrics[1]?.name || "";
  const comparisonColumn = [costName, ...resources.map((r) => r.column)].includes(capacityColumn) ? capacityColumn : costName;
  const reorder = options?.inventory_reorder;
  const itemChoices = reorder?.items.filter((v) => !reorder.dates.includes(v)) ?? [];
  const date = dateColumn || reorder?.dates[0] || "";
  const itemName = itemColumn || itemChoices[0] || "";
  const demand = demandColumn || metrics[0]?.name || "";
  const prediction = options?.prediction_models;
  const targetName = target || prediction?.targets[0]?.name || "";
  const scenarioColumns = options?.source_scenarios?.columns ?? [];
  const money = scenarioColumns.filter((c) => c.currency);
  const quantities = scenarioColumns.filter((c) => !c.currency && c.unit);
  const limitUnit = (f: Amount) => (f === "margin_percent" ? "%" : f === "quantity" ? scenarioColumns.find((c) => c.name === quantity)?.unit ?? "" : scenarioColumns.find((c) => c.name === sales)?.currency ?? "");
  const filters = filter ? [{ column: filter, operator: "eq", value: filterValue }] : [];
  const touch = () => setConfirmed(false);

  function change(next: Tool) {
    setTool(next);
    setSelected(null);
    setConfirmed(false);
    setError("");
    setMessage("");
  }

  function create() {
    if (!options) return;
    let path = "";
    let body: Record<string, unknown> = {};
    if (tool === "large") {
      path = "large-allocations";
      body = {
        name: name.trim() || "Larger resource allocation",
        revision_id: options.revision_id,
        understanding_id: options.understanding_id,
        model: scheduled ? LARGE[2] : compare ? LARGE[1] : LARGE[0],
        ...(scheduled ? { schedule: { period_budgets: periodBudgets, precedence: ordering } } : {}),
        capacity_sensitivity: compare && !scheduled ? { column: comparisonColumn, unit: unitOf(comparisonColumn), capacities: list(capacityLevels) } : null,
        entity_column: entityName,
        cost_column: costName,
        benefit_column: benefitName,
        budget,
        maximum_quantity: Number(maximum),
        resources,
        bounds: bounds.map((b) => ({ candidate: b.candidate, minimum: Number(b.minimum), maximum: Number(b.maximum) })),
        prerequisites: rules.filter((r) => r.kind === "requires").map((r) => ({ candidate: r.first, requires: r.second })),
        exclusions: rules.filter((r) => r.kind === "excludes").map((r) => ({ first: r.first, second: r.second })),
        filters,
        assumptions_confirmed: confirmed,
      };
    } else if (tool === "reorder") {
      path = "inventory-reorders";
      const typed = (row: Item, key: ReorderInput) => (fromColumn[key] || !row[key].trim() ? null : row[key].trim());
      body = {
        name: name.trim() || "Reorder plan",
        revision_id: options.revision_id,
        understanding_id: options.understanding_id,
        filters: [],
        date_column: date,
        item_column: itemName,
        demand_column: demand,
        ...Object.fromEntries(REORDER_INPUTS.map((k) => [REORDER_KEY[k], fromColumn[k] || null])),
        default_lead_time_days: !fromColumn.lead_time_days && defaultLead.trim() ? Number(defaultLead) : null,
        items: items
          .filter((row) => row.item.trim())
          .map((row) => {
            const lead = typed(row, "lead_time_days");
            return { item: row.item.trim(), stock: typed(row, "stock"), reorder_point: typed(row, "reorder_point"), lead_time_days: lead === null ? null : Number(lead), unit_cost: typed(row, "unit_cost") };
          }),
        service_level: level,
        budget: budget.trim() || null,
        assumptions_confirmed: true,
      };
    } else if (tool === "prediction") {
      path = "prediction-models";
      body = { name: name.trim() || `Predict ${targetName}`, revision_id: options.revision_id, understanding_id: options.understanding_id, target_column: targetName, input_columns: inputs };
    } else {
      path = "source-scenarios";
      const drivers = Object.fromEntries(
        Object.entries(ranges)
          .filter(([, v]) => v.low.trim() && v.likely.trim() && v.high.trim())
          .map(([k, v]) => [k, { low: v.low.trim(), likely: v.likely.trim(), high: v.high.trim() }]),
      );
      body = {
        name: name.trim() || "Price, quantity and cost comparison",
        model: limits.length ? SOURCE[1] : SOURCE[0],
        basis,
        constraints: limits.length ? limits.map((l) => ({ ...l, unit: limitUnit(l.field) })) : null,
        quantity_column: quantity,
        sales_column: sales,
        cost_column: variable,
        fixed_cost_column: fixed || null,
        filters: inherited ?? filters,
        alternatives,
        sensitivity: sensitivity ? { driver, percent_changes: list(levels) } : null,
        simulation: simulate ? { drivers, draws: 10000, seed: Number(seed), target: targetValue.trim() ? { field: targetField, direction: targetDirection, value: targetValue.trim() } : null } : null,
        assumptions_confirmed: confirmed,
        row_basis_confirmed: rowConfirmed,
        parent_run_id: parent,
        revision_id: options.revision_id,
        understanding_id: options.understanding_id,
      };
    }
    work("Checking exact inputs and saving private evidence…", async () => {
      const value = await api<Body>(`${root}/decision-analysis/${path}`, { body });
      setSelected(value);
      setConfirmed(false);
      setParent(null);
      setMessage("Saved privately. No source values or external actions changed.");
      setRuns(await api<RunSummary[]>(runsRoot).catch(() => runs));
    });
  }

  const open = (id: string) =>
    work("Replaying the original evidence…", async () => {
      setSelected(await api<Body>(`${runsRoot}/${id}`));
      setMessage("Saved result and original source evidence verified.");
    });

  const review = (status: string, note: string) =>
    work("Recording your private review…", async () => {
      if (!selected) return;
      setSelected(await api<Body>(`${runsRoot}/${selected.run.id}/reviews`, { body: { target: "decision", status, note, expected_version: selected.review_version } }));
      setMessage("Review recorded. No external action was executed.");
    });

  function successor() {
    if (!selected) return;
    const req = selected.run.request;
    setName(`${selected.run.name} · next`.slice(0, 100));
    setBasis(req.basis);
    setQuantity(req.quantity_column);
    setSales(req.sales_column);
    setVariable(req.cost_column);
    setFixed(req.fixed_cost_column || "");
    setInherited(req.filters);
    setAlternatives(req.alternatives.map((a: Alternative) => ({ ...a })));
    setLimits((req.constraints ?? []).map((c: Limit) => ({ field: c.field, operator: c.operator, value: c.value })));
    setSensitivity(!!req.sensitivity);
    setDriver(req.sensitivity?.driver ?? "price");
    setLevels(req.sensitivity?.percent_changes.join(", ") ?? "-10, 0, 10");
    setSimulate(!!req.simulation);
    setRanges({ ...blankRanges(), ...(req.simulation?.drivers ?? {}) });
    setSeed(String(req.simulation?.seed ?? 20261024));
    setTargetValue(req.simulation?.target?.value ?? "");
    setParent(selected.run.id);
    setRowConfirmed(false);
    setConfirmed(false);
    setMessage("Successor ready below. The earlier comparison stays unchanged.");
  }

  const eligible = !options
    ? false
    : tool === "large"
      ? options.state === "ready" && !!options.large_allocations?.available
      : tool === "reorder"
        ? options.state === "ready" && !!reorder?.dates.length && itemChoices.length > 0
        : tool === "prediction"
          ? prediction?.state === "ready" && !!prediction.targets.length && prediction.available
          : options.state === "ready" &&
            ["record", "order", "order_item", "other"].includes(options.source_scenarios?.grain ?? "") &&
            money.some((c) => money.filter((m) => m.currency === c.currency).length >= 2) &&
            quantities.length > 0;
  const notEligible: Record<Tool, string> = {
    large: options?.large_allocations && !options.large_allocations.available ? "The larger solver is unavailable on this server. The budget allocation under Recommendations still works." : "Confirm the source meaning and fixed measurement units first.",
    reorder: "Confirm a complete date column, an item field and a demand quantity with a fixed unit first.",
    prediction: prediction && !prediction.available ? "Prediction models are not available on this server." : "Confirm what your fields mean first. You need a two-value field or a numerical measure to predict.",
    source: "This needs a quantity with a fixed unit and two money columns with the same confirmed currency. Each row must be a transaction or a non-overlapping period.",
  };
  const blocked =
    tool === "large"
      ? !confirmed || costName === benefitName
      : tool === "reorder"
        ? !confirmed
        : tool === "prediction"
          ? !targetName
          : !confirmed || !rowConfirmed || !quantity || !sales || !variable;
  const saved = runs.filter(keep[tool]);
  const measureNames = metrics.map((m) => m.name);
  const percent = (label: string, value: string, set: (v: string) => void, disabled = false) =>
    disabled ? null : <Field label={`${label} (%)`} value={value} onChangeText={(v) => { set(v); touch(); }} keyboardType="numbers-and-punctuation" maxLength={100} />;

  let form: ReactNode = null;
  if (options && eligible) {
    if (tool === "large")
      form = (
        <>
          <P muted>Compare up to {options.large_allocations?.maximum_actions ?? 50} actions using a budget and up to three extra resources. The search has a short time limit; the result says whether the best answer was proved.</P>
          <Pick label="Action identifier" options={options.entities} value={entityName} onChange={(v) => { setEntity(v); touch(); }} />
          <Pick label="Per-unit cost" options={measureNames} value={costName} onChange={(v) => { setCost(v); touch(); }} />
          <Pick label="Per-unit benefit" options={measureNames} value={benefitName} onChange={(v) => { setBenefit(v); touch(); }} />
          <Field label={`Available budget (${unitOf(costName)})`} value={budget} onChangeText={(v) => { setBudget(v); touch(); }} keyboardType="decimal-pad" maxLength={100} />
          <Field label="Maximum units per action (0–100)" value={maximum} onChangeText={(v) => { setMaximum(v); touch(); }} keyboardType="number-pad" maxLength={3} />
          <Disclosure title={`Extra resource limits (${resources.length})`}>
            <Rows
              title="Resource"
              items={resources}
              setItems={(v) => { setResources(v); touch(); }}
              blank={() => ({ column: "", capacity: "" })}
              max={3}
              render={(r, set, i) => (
                <>
                  <Pick label={`Resource ${i + 1}`} options={measureNames.filter((n) => n !== costName && n !== benefitName)} value={r.column} onChange={(column) => set({ column })} />
                  <Field label={`Capacity${r.column ? ` (${unitOf(r.column)})` : ""}`} value={r.capacity} onChangeText={(capacity) => set({ capacity })} keyboardType="decimal-pad" maxLength={100} />
                </>
              )}
            />
          </Disclosure>
          <Disclosure title="Compare alternative capacities">
            {scheduled ? (
              <P muted>Not available together with a period schedule.</P>
            ) : (
              <>
                <Toggle label="Include capacity comparison" value={compare} onChange={(v) => { setCompare(v); touch(); }} />
                {compare ? (
                  <>
                    <Pick label="Resource to compare" options={[...new Set([costName, ...resources.map((r) => r.column)].filter(Boolean))]} value={comparisonColumn} onChange={(v) => { setCapacityColumn(v); touch(); }} />
                    <Field label={`Alternative capacities (${unitOf(comparisonColumn)})`} help="Two to five increasing numbers, separated by commas." value={capacityLevels} onChangeText={(v) => { setCapacityLevels(v); touch(); }} keyboardType="numbers-and-punctuation" maxLength={505} />
                  </>
                ) : null}
              </>
            )}
          </Disclosure>
          <Disclosure title={`Limits for particular actions (${bounds.length})`}>
            <P muted>Type the exact action name from your file. Other actions use zero minimum and the maximum above.</P>
            <Rows
              title="Action limit"
              items={bounds}
              setItems={(v) => { setBounds(v); touch(); }}
              blank={() => ({ candidate: "", minimum: "0", maximum })}
              max={50}
              render={(b, set) => (
                <>
                  <Field label="Action name" value={b.candidate} onChangeText={(candidate) => set({ candidate })} maxLength={200} />
                  <Field label="Minimum" value={b.minimum} onChangeText={(minimum) => set({ minimum })} keyboardType="number-pad" maxLength={3} />
                  <Field label="Maximum" value={b.maximum} onChangeText={(m) => set({ maximum: m })} keyboardType="number-pad" maxLength={3} />
                </>
              )}
            />
          </Disclosure>
          <Disclosure title={`Selection rules (${rules.length})`}>
            <P muted>“Requires” needs at least one unit of the other action. “Cannot go with” prevents both being selected.</P>
            <Rows<Rule>
              title="Rule"
              items={rules}
              setItems={(v) => { setRules(v); touch(); }}
              blank={() => ({ kind: "requires", first: "", second: "" })}
              max={80}
              render={(r, set) => (
                <>
                  <Field label="Action" value={r.first} onChangeText={(first) => set({ first })} maxLength={200} />
                  <PickPairs label="Relationship" options={[["requires", "Requires"], ["excludes", "Cannot go with"]]} value={r.kind} onChange={(kind) => set({ kind })} />
                  <Field label="Other action" value={r.second} onChangeText={(second) => set({ second })} maxLength={200} />
                </>
              )}
            />
          </Disclosure>
          <Disclosure title="Schedule across periods">
            {compare ? (
              <P muted>Turn off the capacity comparison to plan by period.</P>
            ) : (
              <>
                <Toggle label="Plan by period" value={scheduled} onChange={(v) => { setScheduled(v); touch(); }} />
                {scheduled ? (
                  <>
                    <P muted>Each selected action starts and spends its whole cost in one period. Each period has its own budget; the overall budget still applies.</P>
                    <Field
                      label="Number of periods (2–12)"
                      value={String(periodBudgets.length)}
                      onChangeText={(v) => {
                        const count = Math.min(12, Math.max(2, Math.trunc(Number(v)) || 2));
                        setPeriodBudgets((all) => Array.from({ length: count }, (_, i) => all[i] ?? ""));
                        touch();
                      }}
                      keyboardType="number-pad"
                      maxLength={2}
                    />
                    {periodBudgets.map((b, i) => (
                      <Field key={i} label={`Period ${i + 1} budget (${unitOf(costName)})`} value={b} onChangeText={(v) => { setPeriodBudgets((all) => all.map((x, j) => (j === i ? v : x))); touch(); }} keyboardType="decimal-pad" maxLength={100} />
                    ))}
                    <P muted>Ordering rule: the first action can only start strictly after the second, and only if the second is also selected.</P>
                    <Rows
                      title="Ordering rule"
                      items={ordering}
                      setItems={(v) => { setOrdering(v); touch(); }}
                      blank={() => ({ candidate: "", after: "" })}
                      max={40}
                      render={(o, set) => (
                        <>
                          <Field label="Action" value={o.candidate} onChangeText={(candidate) => set({ candidate })} maxLength={200} />
                          <Field label="Only after" value={o.after} onChangeText={(after) => set({ after })} maxLength={200} />
                        </>
                      )}
                    />
                  </>
                ) : null}
              </>
            )}
          </Disclosure>
          <Disclosure title="Optional population filter">
            <Pick label="Include only this group" options={["All rows", ...options.entities]} value={filter || "All rows"} onChange={(v) => { setFilter(v === "All rows" ? "" : v); touch(); }} />
            {filter ? <Field label="Group equals" value={filterValue} onChangeText={(v) => { setFilterValue(v); touch(); }} maxLength={200} /> : null}
          </Disclosure>
          <Toggle label="I confirm each row is one action, resources are per unit and fixed, and benefits add together. This model does not prove real-world effects." value={confirmed} onChange={setConfirmed} />
        </>
      );
    else if (tool === "reorder" && reorder)
      form = (
        <>
          <P muted>Uses your dated demand history to add lead-time demand and safety stock to each reorder point. Items with the fewest days of stock come first.</P>
          <Pick label="History date" options={reorder.dates} value={date} onChange={(v) => { setDateColumn(v); touch(); }} />
          <Pick label="Item" options={itemChoices} value={itemName} onChange={(v) => { setItemColumn(v); touch(); }} />
          <Pick label="Demand quantity" options={measureNames} value={demand} onChange={(v) => { setDemandColumn(v); touch(); }} />
          {REORDER_INPUTS.map((k) => (
            <Pick
              key={k}
              label={`${REORDER_LABEL[k]} from`}
              options={["Typed per item", ...measureNames.filter((n) => n !== demand)]}
              value={fromColumn[k] || "Typed per item"}
              onChange={(v) => { setFromColumn((all) => ({ ...all, [k]: v === "Typed per item" ? "" : v })); touch(); }}
            />
          ))}
          {!fromColumn.lead_time_days ? <Field label="Default lead time (days) · optional" value={defaultLead} onChangeText={(v) => { setDefaultLead(v); touch(); }} keyboardType="number-pad" maxLength={3} /> : null}
          <Pick label="Service level" options={reorder.service_levels.map((l) => LEVEL_LABEL[l] ?? l)} value={LEVEL_LABEL[level] ?? level} onChange={(v) => { setLevel(Object.keys(LEVEL_LABEL).find((k) => LEVEL_LABEL[k] === v) ?? v); touch(); }} />
          <Field label="Budget · optional" value={budget} onChangeText={(v) => { setBudget(v); touch(); }} keyboardType="decimal-pad" placeholder="No budget limit" maxLength={100} />
          <Disclosure title={`Items and typed values (${items.length})`}>
            <P muted>List up to {reorder.maximum_items} items, or leave empty to plan every item in the history. Column values use each item's latest dated row.</P>
            <Rows
              title="Item"
              items={items}
              setItems={(v) => { setItems(v); touch(); }}
              blank={() => ({ item: "", stock: "", reorder_point: "", lead_time_days: "", unit_cost: "" })}
              max={reorder.maximum_items}
              render={(row, set) => (
                <>
                  <Field label="Item" value={row.item} onChangeText={(item) => set({ item })} maxLength={200} />
                  {REORDER_INPUTS.filter((k) => !fromColumn[k]).map((k) => (
                    <Field key={k} label={REORDER_LABEL[k]} value={row[k]} onChangeText={(v) => set({ [k]: v } as Partial<Item>)} keyboardType="decimal-pad" maxLength={100} />
                  ))}
                </>
              )}
            />
          </Disclosure>
          <Toggle label="I confirm the history, stock, reorder points, lead times and costs are my assumptions. The plan is a recommendation, not an order." value={confirmed} onChange={setConfirmed} />
        </>
      );
    else if (tool === "prediction" && prediction)
      form = (
        <>
          <P muted>We train a simple model on most rows, test it on {prediction.holdout_percent}% of rows it never saw, and say plainly whether it beats a simple guess.</P>
          <Pick
            label="Field to predict"
            options={prediction.targets.map((t) => t.name)}
            value={targetName}
            onChange={(v) => {
              setTarget(v);
              setInputs((all) => all.filter((x) => x !== v));
            }}
          />
          <Text style={s.label}>Fields it may use (optional, at most {prediction.maximum_inputs})</Text>
          <P muted>Leave all unticked to use every suitable field. Fields that would give away the answer or act like IDs are switched off.</P>
          {prediction.inputs
            .filter((i) => i.name !== targetName)
            .map((i) =>
              i.excluded_reason ? (
                <P key={i.name} muted>
                  {i.name} · not used: {i.excluded_reason}
                </P>
              ) : (
                <Toggle
                  key={i.name}
                  label={i.name}
                  value={inputs.includes(i.name)}
                  onChange={(on) => setInputs((all) => (on ? (all.length >= prediction.maximum_inputs ? all : [...all, i.name]) : all.filter((x) => x !== i.name)))}
                />
              ),
            )}
          <P muted>Uses up to {prediction.maximum_rows} rows (a fixed random sample of bigger files).</P>
        </>
      );
    else if (tool === "source") {
      const mapped = (label: string, options: typeof scenarioColumns, value: string, set: (v: string) => void, none?: string) => (
        <Pick
          label={label}
          options={[...(none ? [none] : []), ...options.map((c) => `${c.name} · ${c.currency || c.unit}`)]}
          value={value ? `${value} · ${scenarioColumns.find((c) => c.name === value)?.currency || scenarioColumns.find((c) => c.name === value)?.unit}` : none ?? ""}
          onChange={(v) => {
            set(v === none ? "" : options.find((c) => `${c.name} · ${c.currency || c.unit}` === v)?.name ?? "");
            setConfirmed(false);
            setRowConfirmed(false);
          }}
        />
      );
      form = (
        <>
          <P muted>Choose the matching columns, then enter your assumptions. We show sales, included costs and the amount left. We do not guess how customers will respond.</P>
          <PickPairs label="How sales and costs are stored" options={[["per_unit", "Per unit"], ["row_totals", "Row totals"]]} value={basis} onChange={(v) => { setBasis(v); setRowConfirmed(false); touch(); }} />
          {mapped("Quantity column", quantities, quantity, setQuantity)}
          {mapped(basis === "per_unit" ? "Price per unit column" : "Sales total column", money, sales, setSales)}
          {mapped(basis === "per_unit" ? "Variable cost per unit column" : "Variable cost total column", money, variable, setVariable)}
          {mapped("Fixed cost allocated per row", money, fixed, (v) => {
            setFixed(v);
            if (!v) {
              setAlternatives((all) => all.map((a) => ({ ...a, fixed_cost: "0" })));
              if (driver === "fixed_cost") setDriver("price");
            }
          }, "No fixed costs")}
          {inherited ? (
            <Card>
              <P muted>Using the saved row group of the earlier comparison.</P>
              <Button kind="ghost" label="Choose a different row group" onPress={() => { setInherited(null); setParent(null); setRowConfirmed(false); }} />
            </Card>
          ) : (
            <Disclosure title="Choose a row group (optional)">
              <Pick label="Population field" options={["All eligible rows", ...options.entities]} value={filter || "All eligible rows"} onChange={(v) => { setFilter(v === "All eligible rows" ? "" : v); setRowConfirmed(false); }} />
              {filter ? <Field label="Population value" value={filterValue} onChangeText={(v) => { setFilterValue(v); setRowConfirmed(false); }} maxLength={200} /> : null}
            </Disclosure>
          )}
          <Toggle label="Each row contributes once. Sales and variable costs match this quantity unit; included fixed costs are allocated once. The chosen periods do not overlap." value={rowConfirmed} onChange={(v) => { setRowConfirmed(v); touch(); }} />
          <Text style={s.label}>Changes to compare (−100 to 10,000%)</Text>
          <P muted>Zero keeps an input unchanged. Quantity changes independently of price; it is your assumption.</P>
          <Rows
            title="Alternative"
            items={alternatives}
            setItems={(v) => { setAlternatives(v.length ? v : [blankAlt(1)]); touch(); }}
            blank={() => blankAlt(alternatives.length + 1)}
            max={5}
            render={(a, set) => (
              <>
                <Field label="Name" value={a.name} onChangeText={(n) => { set({ name: n }); touch(); }} maxLength={100} />
                {DRIVERS.map((d) => percent(DRIVER_LABEL[d], a[d], (v) => set({ [d]: v } as Partial<Alternative>), d === "fixed_cost" && !fixed))}
              </>
            )}
          />
          <Disclosure title="Explore one change across several values">
            <Toggle label="Include a sensitivity comparison" value={sensitivity} onChange={(v) => { setSensitivity(v); touch(); }} />
            {sensitivity ? (
              <>
                <PickPairs label="Change" options={DRIVERS.filter((d) => d !== "fixed_cost" || fixed).map((d) => [d, DRIVER_LABEL[d]] as [Driver, string])} value={driver} onChange={(v) => { setDriver(v); touch(); }} />
                <Field label="Percentages, separated by commas" help="Two to 21 increasing values." value={levels} onChangeText={(v) => { setLevels(v); touch(); }} keyboardType="numbers-and-punctuation" maxLength={2100} />
              </>
            ) : null}
          </Disclosure>
          <Disclosure title="Simulate uncertain changes (low / likely / high)">
            <Toggle label="Include a simulation of 10,000 seeded draws" value={simulate} onChange={(v) => { setSimulate(v); touch(); }} />
            {simulate ? (
              <>
                <P muted>Leave a change blank to keep it at zero. The result is a simulation under your ranges, not a forecast.</P>
                {DRIVERS.filter((d) => d !== "fixed_cost" || fixed).map((d) => (
                  <View key={d} style={{ gap: space(1) }}>
                    <Text style={s.label}>{DRIVER_LABEL[d]}</Text>
                    {(["low", "likely", "high"] as const).map((b) => (
                      <Field key={b} label={`${b} (%)`} value={ranges[d][b]} onChangeText={(v) => { setRanges((all) => ({ ...all, [d]: { ...all[d], [b]: v } })); touch(); }} keyboardType="numbers-and-punctuation" maxLength={100} />
                    ))}
                  </View>
                ))}
                <Field label="Simulation seed" help="The same seed always gives the same draws." value={seed} onChangeText={(v) => { setSeed(v); touch(); }} keyboardType="number-pad" maxLength={10} />
                <PickPairs label="Target outcome" options={AMOUNTS.map((f) => [f, AMOUNT_LABEL[f]] as [Amount, string])} value={targetField} onChange={(v) => { setTargetField(v); touch(); }} />
                <PickPairs label="Direction" options={[["above", "Above"], ["below", "Below"]]} value={targetDirection} onChange={(v) => { setTargetDirection(v); touch(); }} />
                <Field label={`Target value (${limitUnit(targetField)}) · optional`} value={targetValue} onChangeText={(v) => { setTargetValue(v); touch(); }} keyboardType="numbers-and-punctuation" maxLength={100} />
              </>
            ) : null}
          </Disclosure>
          <Disclosure title={`Keep outcomes within your limits (${limits.length})`}>
            <P muted>A passing check only means your stated limit was met.</P>
            <Rows<Limit>
              title="Limit"
              items={limits}
              setItems={(v) => { setLimits(v); touch(); }}
              blank={() => ({ field: "remaining", operator: "minimum", value: "" })}
              max={12}
              render={(l, set) => (
                <>
                  <PickPairs label="Amount" options={AMOUNTS.map((f) => [f, AMOUNT_LABEL[f]] as [Amount, string])} value={l.field} onChange={(field) => set({ field })} />
                  <PickPairs label="Boundary" options={[["minimum", "At least"], ["maximum", "At most"]]} value={l.operator} onChange={(operator) => set({ operator })} />
                  <Field label={`Value (${limitUnit(l.field)})`} value={l.value} onChangeText={(value) => set({ value })} keyboardType="numbers-and-punctuation" maxLength={100} />
                </>
              )}
            />
          </Disclosure>
          {parent ? (
            <Card>
              <P muted>This creates a successor and keeps the earlier comparison.</P>
              <Button kind="ghost" label="Make an independent comparison" onPress={() => setParent(null)} />
            </Card>
          ) : null}
          <Toggle label="I confirm these changes and the fixed row mix are my assumptions. The result is not a forecast, a causal effect or audited net profit." value={confirmed} onChange={setConfirmed} />
        </>
      );
    }
  }

  const exportKind = tool === "source" ? "scenario" : tool === "prediction" ? null : "allocation";

  return (
    <Screen kicker="Declared inputs · private decisions" title="Decision tools" onBack={nav.back}>
      <PickPairs label="Tool" options={TOOLS} value={tool} onChange={change} />
      <ErrorText text={error} />
      <Notice text={message} tone="success" />
      {!options ? (
        error ? <Button kind="secondary" label="Try again" onPress={() => load().catch((c) => setError(why(c, "Could not load analysis options.")))} /> : <Loading label="Loading your fields…" />
      ) : !eligible ? (
        <Card>
          <P>{notEligible[tool]}</P>
          <P muted>Open the file's questions from Analytics to review meanings and units.</P>
        </Card>
      ) : (
        <Disclosure key={tool} title="Set up and save" initiallyOpen>
          <Field label="Name (optional)" value={name} onChangeText={setName} maxLength={100} />
          {form}
          <Button label={tool === "prediction" ? "Build and test the model" : "Calculate and save privately"} onPress={create} busy={!!pending} disabled={blocked} />
        </Disclosure>
      )}
      {pending ? <Loading label={pending} /> : null}
      {selected ? (
        <Receipt
          key={`${selected.run.id}-${selected.review_version}`}
          title={selected.run.name}
          kicker="Saved privately"
          stamp={selected.current ? "Current" : "Historical"}
          stampTone={selected.current ? "field" : "muted"}
          footer={`${selected.run.method_version ?? ""} · ${when(selected.run.created_at)}`}
        >
          <P muted>{selected.current ? "Current source and meanings." : "Historical source or meanings: review current data before acting."}</P>
          {tool === "large" ? <LargeResult body={selected} /> : tool === "reorder" ? <ReorderResult body={selected} /> : tool === "prediction" ? <PredictionResult body={selected} /> : <SourceResult body={selected} />}
          <View style={{ marginTop: space(3), gap: space(3) }}>
            {tool === "large" ? (
              <DecisionReview body={selected} pending={!!pending} onReview={review} statuses={[["approved", "Approve recommendation"], ["rejected", "Reject recommendation"], ["pending", "Reopen for review"]]} />
            ) : tool === "reorder" ? (
              <DecisionReview body={selected} pending={!!pending} onReview={review} statuses={[["approved", "Approve plan"], ["rejected", "Reject plan"]]} />
            ) : null}
            {exportKind ? <ExportActions path={`${datasetRoot}/analyses/${selected.run.id}/export?kind=${exportKind}`} label={tool === "source" ? "what-if" : "plan"} chart={tool !== "reorder"} /> : null}
            {tool === "source" ? <Button kind="secondary" label="Create a successor" onPress={successor} disabled={!!pending} /> : null}
            <Button kind="ghost" label="Replay original evidence" onPress={() => open(selected.run.id)} disabled={!!pending} />
          </View>
        </Receipt>
      ) : null}
      <H>Saved {TOOLS.find(([k]) => k === tool)?.[1].toLowerCase()} runs</H>
      <P muted>Only you can view these runs and reviews.</P>
      {options && !saved.length ? <Empty title="Nothing saved yet." /> : null}
      {saved.map((r) => (
        <ListItem key={r.id} title={r.name} meta={when(r.created_at)} onPress={() => open(r.id)} />
      ))}
    </Screen>
  );
}
