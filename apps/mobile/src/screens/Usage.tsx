/* Use case: Workspace usage for owners and admins on the phone.
What it does: Shows the seat/upload/storage summary, the aggregate team activity and retention report and, for owners, recorded AI usage with its allowance, always as the exact counts the API returns. */

import { useEffect, useState } from "react";
import { api } from "../api";
import { useNav } from "../nav";
import {
  Bars,
  Button,
  Choice,
  Disclosure,
  Empty,
  Line,
  Lines,
  Loading,
  Notice,
  P,
  Receipt,
  Screen,
  Table,
  useLoad,
  why,
} from "../ui";

type Count = number | string;
type ProductUsage = {
  as_of: string;
  period: { start: string; end: string; weeks: number; timezone: string };
  summary: Record<"active_users" | "active_members" | "current_members" | "activated_members" | "never_active_members" | "inactive_14d_members", Count>;
  weekly: { week_start: string; active_users: Count; actions: Count; complete: boolean }[];
  features: { feature: string; actions: Count; users: Count }[];
  cohorts: { cohort_week: string; users: Count; cells: { week_offset: number; eligible: boolean; retained: Count | null; rate_percent: string | null }[] }[];
  usage: Record<"uploads" | "storage_bytes" | "queries_completed" | "queries_failed" | "forecasts_created", Count>;
  definitions: Record<string, string>;
  limitations: string[];
};
type ModelUsage = {
  starts_at: string;
  ends_at: string;
  counts: { attempts: number; released_before_dispatch: number; in_flight: number; unknown_cost_attempts: number };
  costs: { currency: string | null; known_cost: string | null; held_exposure: string; priced_attempts: number; unknown_attempts: number }[];
  tokens: { input_tokens: string | null; output_tokens: string | null; cached_input_tokens: string | null };
  allowance: null | {
    plan_key: string;
    starts_at: string;
    ends_at: string;
    max_attempts: number | null;
    max_in_flight: number | null;
    currency: string | null;
    spend_limit: string | null;
    current_totals: { attempts: number; in_flight: number; known_cost: string; held_exposure: string; unknown_attempts: number };
    availability: { can_start_next: boolean; code: string | null };
  };
  limitation: string;
};
type Basic = { active_seats: number; seat_limit: number; uploads: number; storage_bytes: number };

const REASONS: Record<string, string> = {
  usage_window: "The allowance period is not active.",
  usage_attempt_limit: "This workspace has used its request allowance.",
  usage_concurrency: "The allowed number of requests is already running. Try again when they finish.",
  usage_spend_limit: "Recorded costs and money reserved for requests have reached the configured limit.",
  usage_unresolved: "Earlier costs need review before this spending allowance can be used.",
};
const utc = (value: string) => `${value.slice(0, 19).replace("T", " ")} UTC`;
const money = (value: string | null, currency: string | null) => (value === null ? "Unknown" : `${value}${currency ? ` ${currency}` : ""}`);
const human = (value: string) => value.replace(/_/g, " ");

export function UsageScreen() {
  const nav = useNav();
  const wid = nav.workspaceId;
  const role = useLoad(async () => {
    const [me, members] = await Promise.all([api<{ id: string }>("/auth/me"), api<{ user_id: string; role: string }[]>(`/workspaces/${wid}/members`)]);
    return members.find((m) => m.user_id === me.id)?.role ?? "member";
  }, [wid]);
  const [view, setView] = useState<"workspace" | "activity" | "ai">("workspace");
  const owner = role.data === "owner";
  const manager = owner || role.data === "admin";

  return (
    <Screen kicker="Workspace" title="Usage & retention" onBack={nav.back}>
      <Notice tone="error" text={role.error} />
      {!role.data ? (
        role.error ? null : <Loading label="Checking your role…" />
      ) : !manager ? (
        <Empty title="Owners and admins only" text="Ask the workspace owner if you need these reports. Your plan usage is under Plan, usage and account." />
      ) : (
        <>
          <Choice
            label="Usage view"
            value={view}
            onChange={setView}
            options={[["workspace", "Workspace"], ["activity", "Team activity"], ...(owner ? ([["ai", "AI usage"]] as const) : [])]}
          />
          {view === "workspace" ? <BasicUsage workspaceId={wid} /> : view === "activity" ? <TeamActivity workspaceId={wid} /> : <AiUsage workspaceId={wid} />}
        </>
      )}
    </Screen>
  );
}

function BasicUsage({ workspaceId }: { workspaceId: string }) {
  const { data, error, reload } = useLoad(() => api<Basic>(`/workspaces/${workspaceId}/usage`), [workspaceId]);
  if (error) return <Notice tone="error" text={error} />;
  if (!data) return <Loading label="Loading workspace usage…" />;
  return (
    <Receipt title="This workspace" stamp="Exact">
      <Line label="Seats used" value={`${data.active_seats} of ${data.seat_limit}`} />
      <Line label="Uploads" value={data.uploads} />
      <Line label="Bytes retained" value={data.storage_bytes} />
      <Button kind="ghost" label="Refresh usage" onPress={reload} />
    </Receipt>
  );
}

function TeamActivity({ workspaceId }: { workspaceId: string }) {
  const [weeks, setWeeks] = useState<"4" | "8" | "12">("8");
  const { data, error, reload } = useLoad(() => api<ProductUsage>(`/workspaces/${workspaceId}/product-usage?weeks=${weeks}`), [workspaceId, weeks]);
  const offsets = data ? Math.max(0, ...data.cohorts.map((c) => c.cells.length)) : 0;
  return (
    <>
      <P muted>Whether people return to useful work. These aggregate signals describe recorded activity; inactivity is not a prediction of churn.</P>
      <Choice label="Reporting window" value={weeks} onChange={setWeeks} options={[["4", "4 weeks"], ["8", "8 weeks"], ["12", "12 weeks"]]} />
      <Notice tone="error" text={error} />
      {!data ? (
        error ? null : <Loading label="Loading aggregate product activity…" />
      ) : (
        <>
          <Receipt title="Members" kicker={`${data.period.start.slice(0, 10)} to ${data.period.end.slice(0, 10)} · ${data.period.timezone}`} footer={`As of ${utc(data.as_of)}`}>
            <Line label="Active users" value={data.summary.active_users} strong />
            <Line label="Active members" value={data.summary.active_members} />
            <Line label="Current members" value={data.summary.current_members} />
            <Line label="Activated members" value={data.summary.activated_members} />
            <Line label="Never active" value={data.summary.never_active_members} />
            <Line label="Inactive 14 days" value={data.summary.inactive_14d_members} />
          </Receipt>
          <Receipt title="Weekly activity" stamp="UTC weeks">
            <Bars rows={data.weekly.map((w) => ({ label: `${w.week_start.slice(0, 10)}${w.complete ? "" : " (partial)"}`, value: w.active_users }))} />
            <Table columns={["Week", "Active users", "Actions", "Complete"]} rows={data.weekly.map((w) => [w.week_start.slice(0, 10), w.active_users, w.actions, w.complete ? "yes" : "no"])} />
          </Receipt>
          <Receipt title="Feature use">
            <Table columns={["Feature", "Actions", "Users"]} rows={data.features.map((f) => [human(f.feature), f.actions, f.users])} />
          </Receipt>
          {data.cohorts.length ? (
            <Receipt title="Retention by sign-up week">
              <Table
                columns={["Cohort", "Users", ...Array.from({ length: offsets }, (_, i) => `Week ${i}`)]}
                rows={data.cohorts.map((c) => [
                  c.cohort_week.slice(0, 10),
                  c.users,
                  ...c.cells.map((cell) => (cell.eligible ? (cell.rate_percent === null ? "—" : `${cell.retained ?? "—"} · ${cell.rate_percent}%`) : "not yet")),
                ])}
              />
            </Receipt>
          ) : null}
          <Receipt title="Work done">
            <Line label="Uploads" value={data.usage.uploads} />
            <Line label="Storage bytes" value={data.usage.storage_bytes} />
            <Line label="Queries completed" value={data.usage.queries_completed} />
            <Line label="Queries failed" value={data.usage.queries_failed} />
            <Line label="Forecasts created" value={data.usage.forecasts_created} />
          </Receipt>
          <Disclosure title="How these are counted">
            {Object.entries(data.definitions).map(([key, text]) => (
              <P key={key}>
                {human(key)}: {text}
              </P>
            ))}
            <Lines items={data.limitations} />
          </Disclosure>
          <Button kind="secondary" label="Refresh report" onPress={reload} />
        </>
      )}
    </>
  );
}

function AiUsage({ workspaceId }: { workspaceId: string }) {
  const [days, setDays] = useState<"7" | "30" | "90">("30");
  const { data, error, reload } = useLoad(() => api<ModelUsage>(`/workspaces/${workspaceId}/model-usage?days=${days}`), [workspaceId, days]);
  return (
    <>
      <P muted>Recorded requests, known costs and the allowance set for this workspace.</P>
      <Choice label="Reporting window" value={days} onChange={setDays} options={[["7", "7 days"], ["30", "30 days"], ["90", "90 days"]]} />
      <Notice tone="error" text={error} />
      {!data ? (
        error ? null : <Loading label="Loading recorded AI usage…" />
      ) : (
        <>
          <Receipt title="Requests" kicker={`${utc(data.starts_at)} to ${utc(data.ends_at)}`}>
            <Line label="Recorded attempts" value={data.counts.attempts} strong />
            <Line label="Still active" value={data.counts.in_flight} />
            <Line label="Released before sending" value={data.counts.released_before_dispatch} />
            <Line label="Unknown cost" value={data.counts.unknown_cost_attempts} />
            <Line label="Input tokens" value={data.tokens.input_tokens ?? "Not reported"} />
            <Line label="Output tokens" value={data.tokens.output_tokens ?? "Not reported"} />
            <Line label="Cached input tokens" value={data.tokens.cached_input_tokens ?? "Not reported"} />
          </Receipt>
          {data.costs.map((c, i) => (
            <Receipt key={`${c.currency}-${i}`} title={`Costs ${c.currency ?? "(no currency)"}`}>
              <Line label="Known cost" value={money(c.known_cost, c.currency)} strong />
              <Line label="Reserved for running requests" value={money(c.held_exposure, c.currency)} />
              <Line label="Priced attempts" value={c.priced_attempts} />
              <Line label="Unpriced attempts" value={c.unknown_attempts} />
            </Receipt>
          ))}
          {data.allowance ? (
            <Receipt
              title={`Allowance · ${data.allowance.plan_key}`}
              stamp={data.allowance.availability.can_start_next ? "Available" : "Paused"}
              stampTone={data.allowance.availability.can_start_next ? "field" : "danger"}
              kicker={`${utc(data.allowance.starts_at)} to ${utc(data.allowance.ends_at)}`}
            >
              <Line label="Attempts" value={`${data.allowance.current_totals.attempts} / ${data.allowance.max_attempts ?? "no limit"}`} />
              <Line label="Running" value={`${data.allowance.current_totals.in_flight} / ${data.allowance.max_in_flight ?? "no limit"}`} />
              <Line label="Known cost" value={money(data.allowance.current_totals.known_cost, data.allowance.currency)} />
              <Line label="Reserved" value={money(data.allowance.current_totals.held_exposure, data.allowance.currency)} />
              <Line label="Spend limit" value={money(data.allowance.spend_limit, data.allowance.currency)} />
              {data.allowance.availability.code ? <P muted>{REASONS[data.allowance.availability.code] ?? human(data.allowance.availability.code)}</P> : null}
            </Receipt>
          ) : (
            <P muted>No AI allowance is set for this workspace.</P>
          )}
          <P muted>{data.limitation}</P>
          <Button kind="secondary" label="Refresh AI usage" onPress={reload} />
        </>
      )}
    </>
  );
}
