/* Use case: The staff-only operations console on the phone.
What it does: Checks the person's staff role, then lets staff admins search workspace metadata and job health, assign local plan allowances, acknowledge or resolve incidents and adjust incident alert limits, and lets support staff work the support queue (read, reply, change status/priority/assignee, reopen); others see a polite staff-only notice. */

import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { api } from "../api";
import { useNav } from "../nav";
import { color, space } from "../theme";
import { percentOf, pointsOf } from "../admin-values";
import { Button, Choice, Disclosure, Empty, Field, Kicker, Line, ListItem, Loading, Notice, P, Pick, Receipt, Screen, Stamp, Toggle, s, when, why } from "../ui";

type Summary = { id: string; name: string; created_at: string; seat_limit: number; active_seats: number; uploads: number; storage_bytes: number; plan: { id: string; billing: string } };
type Detail = Summary & { owners: { id: string; email: string }[]; datasets: number; documents: number; forecasts: number; jobs: Record<string, number>; support: Record<string, number> };
type Incident = { id: string; title: string; code: string; component: string; severity: string; status: string; version: number; occurrences: number; first_seen: string; last_seen: string };
type Collector = { running: boolean; last_success: string | null; last_failure: string | null; pending: number };
type Ticket = { id: string; workspace_id: string; subject: string; category: string; status: string; priority: string; assignee_id: string | null; version: number; updated_at: string };
type TicketDetail = {
  ticket: Ticket & { description: string };
  events: { id: string; actor_role: "requester" | "staff"; kind: string; body: string | null; status: string; priority: string; created_at: string }[];
  diagnostics: null | { status: string; current_stage: string | null; failure_code: string | null };
};
const STATUSES = ["open", "triaged", "in_progress", "waiting_on_customer", "escalated", "resolved"];
const human = (value: string) => value.replace(/_/g, " ");

export function AdminScreen() {
  const nav = useNav();
  const [role, setRole] = useState<"admin" | "support" | null | undefined>(undefined);
  const [tab, setTab] = useState<"workspaces" | "incidents" | "support">("support");
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ role: "admin" | "support" | null }>("/admin/access")
      .then((r) => {
        setRole(r.role);
        if (r.role === "admin") setTab("workspaces");
      })
      .catch((cause) => {
        setRole(null);
        if ((cause as { status?: number }).status !== 403) setError(why(cause, "Could not check staff access."));
      });
  }, []);

  return (
    <Screen kicker="Staff" title="Admin console" onBack={nav.back}>
      <Notice tone="error" text={error} />
      {role === undefined ? (
        <Loading label="Checking staff access…" />
      ) : role === null ? (
        <Empty title="Staff only" text="This console is for Osalytix staff. Your workspace settings are under Workspaces & access." />
      ) : (
        <>
          <P muted>Account-safe metadata only. Staff access never grants dataset or answer access.</P>
          {role === "admin" ? (
            <Choice
              label="Console view"
              value={tab}
              onChange={setTab}
              options={[
                ["workspaces", "Workspaces"],
                ["incidents", "Incidents"],
                ["support", "Support"],
              ]}
            />
          ) : null}
          {tab === "workspaces" && role === "admin" ? <Workspaces /> : tab === "incidents" && role === "admin" ? <Incidents /> : <SupportQueue />}
        </>
      )}
    </Screen>
  );
}

function Workspaces() {
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<Summary[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load(append: boolean, q = search) {
    setBusy(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: "25" });
      if (q.trim()) params.set("q", q.trim());
      if (append && next) params.set("cursor", next);
      const page = await api<{ workspaces: Summary[]; next_cursor: string | null }>(`/admin/workspaces?${params.toString()}`);
      setItems((old) => (append ? [...(old ?? []), ...page.workspaces] : page.workspaces));
      setNext(page.next_cursor);
    } catch (cause) {
      setError(why(cause, "Could not load workspaces."));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    load(false, "");
  }, []);

  return (
    <>
      <Field label="Search workspaces" value={search} onChangeText={setSearch} returnKeyType="search" onSubmitEditing={() => load(false)} autoCapitalize="none" />
      <Button kind="secondary" label="Search" onPress={() => load(false)} busy={busy} />
      <Notice tone="error" text={error} />
      {detail ? (
        <Receipt title={detail.name} kicker={`Created ${when(detail.created_at)}`} stamp={detail.plan.billing}>
          <Line label="Seats" value={`${detail.active_seats} / ${detail.seat_limit}`} />
          <Line label="Uploads" value={detail.uploads} />
          <Line label="Storage bytes" value={detail.storage_bytes} />
          <Line label="Datasets" value={detail.datasets} />
          <Line label="Documents" value={detail.documents} />
          <Line label="Forecasts" value={detail.forecasts} />
          <Line label="Owners" value={detail.owners.map((o) => o.email).join(", ") || "—"} />
          {Object.entries(detail.jobs).map(([k, v]) => (
            <Line key={`job-${k}`} label={`Jobs ${human(k)}`} value={v} />
          ))}
          {Object.entries(detail.support).map(([k, v]) => (
            <Line key={`support-${k}`} label={`Support ${human(k)}`} value={v} />
          ))}
          <PlanAssignment workspaceId={detail.id} />
          <Button kind="ghost" label="Close" onPress={() => setDetail(null)} />
        </Receipt>
      ) : null}
      {!items ? (
        <Loading label="Loading workspaces…" />
      ) : !items.length ? (
        <P muted>No workspaces match.</P>
      ) : (
        items.map((w) => (
          <ListItem
            key={w.id}
            title={w.name}
            meta={`${w.active_seats}/${w.seat_limit} SEATS · ${w.uploads} UPLOADS · ${w.plan.id.toUpperCase()}`}
            onPress={() =>
              api<Detail>(`/admin/workspaces/${w.id}`)
                .then(setDetail)
                .catch((cause) => setError(why(cause, "Could not open this workspace.")))
            }
          />
        ))
      )}
      {next ? <Button kind="ghost" label="Load more" onPress={() => load(true)} disabled={busy} /> : null}
    </>
  );
}

function Incidents() {
  const [filter, setFilter] = useState("active");
  const [report, setReport] = useState<{ incidents: Incident[]; collector: Collector; metrics?: Metric[] } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () =>
    api<{ incidents: Incident[]; collector: Collector; metrics?: Metric[] }>(`/admin/incidents?status=${filter}`)
      .then(setReport)
      .catch((cause) => setError(why(cause, "Could not load incidents.")));
  useEffect(() => {
    setReport(null);
    load();
  }, [filter]);

  async function change(value: Incident, status: "acknowledged" | "resolved") {
    setBusy(true);
    setError("");
    try {
      await api(`/admin/incidents/${value.id}`, { method: "PATCH", body: { expected_version: value.version, status } });
      await load();
    } catch (cause) {
      setError(why(cause, "Could not update the incident."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Pick label="Show" value={filter} options={["active", "open", "acknowledged", "resolved", "all"]} onChange={setFilter} />
      <Notice tone="error" text={error} />
      {!report ? (
        <Loading label="Loading incidents…" />
      ) : (
        <>
          <Notice
            tone={report.collector.running ? "success" : "error"}
            text={`${report.collector.running ? "Collector is running" : "Collection needs attention"}. Last success: ${when(report.collector.last_success)}. ${report.collector.pending} queued request errors.`}
          />
          {!report.incidents.length ? <Empty title="No incidents" /> : null}
          {report.incidents.map((i) => (
            <Receipt key={i.id} title={i.title} kicker={`${i.component} · ${i.code}`} stamp={human(i.status)} stampTone={i.status === "resolved" ? "field" : "danger"}>
              <Line label="Severity" value={i.severity} />
              <Line label="Occurrences" value={i.occurrences} />
              <Line label="First seen" value={when(i.first_seen)} />
              <Line label="Last seen" value={when(i.last_seen)} />
              <View style={s.row}>
                {i.status === "open" ? <Button kind="secondary" label="Acknowledge" onPress={() => change(i, "acknowledged")} disabled={busy} /> : null}
                {i.status !== "resolved" ? <Button kind="ghost" label="Resolve" onPress={() => change(i, "resolved")} disabled={busy} /> : null}
              </View>
            </Receipt>
          ))}
          {report.metrics?.length ? <Thresholds metrics={report.metrics} onSaved={load} /> : null}
        </>
      )}
    </>
  );
}

type Policy = { category: string; version: number; enabled: boolean; window_minutes: number; minimum_requests: number; minimum_failures: number; failure_basis_points: number };
type Metric = {
  category: string;
  title: string;
  policy: Policy;
  state: "disabled" | "insufficient_data" | "alert" | "below_threshold";
  requests: number;
  rejected: number;
  failure_rate: { numerator: string; denominator: string; percent_display: string | null };
  mean_response_start_ms: string | null;
};
const METRIC_STATE = { disabled: "Alert off", insufficient_data: "Not enough requests", alert: "Above limit", below_threshold: "Below limit" };
const WHOLE = /^\d+$/;

function Thresholds({ metrics, onSaved }: { metrics: Metric[]; onSaved: () => void }) {
  const [category, setCategory] = useState(metrics[0].category);
  const selected = metrics.find((m) => m.category === category) ?? metrics[0];
  return (
    <>
      <Kicker>Recorded request outcomes</Kicker>
      {metrics.map((m) => (
        <Receipt key={m.category} title={m.title} stamp={METRIC_STATE[m.state]} stampTone={m.state === "alert" ? "danger" : "field"}>
          <Line label={`Requests · last ${m.policy.window_minutes} minutes`} value={m.requests} />
          <Line
            label="Server failures / requests"
            value={`${m.failure_rate.numerator} / ${m.failure_rate.denominator}${m.failure_rate.percent_display !== null ? ` (${m.failure_rate.percent_display}%)` : ""}`}
          />
          <Line label="Rejected inputs or access" value={m.rejected} />
          <Line label="Mean time to response headers" value={m.mean_response_start_ms !== null ? `${m.mean_response_start_ms} ms` : "No measurement yet"} />
        </Receipt>
      ))}
      <Disclosure title="Adjust local alert limits">
        <P muted>These limits control this screen only. They do not send email or page staff.</P>
        <Pick label="Request category" value={selected.title} options={metrics.map((m) => m.title)} onChange={(t) => setCategory(metrics.find((m) => m.title === t)?.category ?? category)} />
        <ThresholdForm key={`${selected.category}-${selected.policy.version}`} policy={selected.policy} onSaved={onSaved} />
      </Disclosure>
    </>
  );
}

function ThresholdForm({ policy, onSaved }: { policy: Policy; onSaved: () => void }) {
  const [enabled, setEnabled] = useState(policy.enabled);
  const [windowMinutes, setWindowMinutes] = useState(String(policy.window_minutes));
  const [requests, setRequests] = useState(String(policy.minimum_requests));
  const [failures, setFailures] = useState(String(policy.minimum_failures));
  const [percent, setPercent] = useState(percentOf(policy.failure_basis_points));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  async function save() {
    const points = pointsOf(percent);
    const numbers = [windowMinutes, requests, failures];
    if (!numbers.every((v) => WHOLE.test(v)) || Number(windowMinutes) < 1 || Number(windowMinutes) > 60 || Number(requests) < 1 || Number(failures) < 1)
      return setNote("Look back is 1–60 minutes; minimum requests and failures are whole numbers of at least 1.");
    if (points === null) return setNote("The failure rate limit is a percentage from 0 to 100 with at most two decimals.");
    setBusy(true);
    setNote("");
    try {
      await api(`/admin/incidents/thresholds/${policy.category}`, {
        method: "PUT",
        body: {
          expected_version: policy.version,
          enabled,
          window_minutes: Number(windowMinutes),
          minimum_requests: Number(requests),
          minimum_failures: Number(failures),
          failure_basis_points: points,
        },
      });
      setNote("Alert settings saved. The next view uses the new limits.");
      onSaved();
    } catch (cause) {
      setNote(why(cause, "Alert settings could not be saved. Reload and try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Toggle label="Enable this in-app alert" value={enabled} onChange={setEnabled} />
      <Field label="Look back (completed minutes, 1–60)" value={windowMinutes} onChangeText={setWindowMinutes} keyboardType="number-pad" maxLength={2} />
      <Field label="Minimum recorded requests" value={requests} onChangeText={setRequests} keyboardType="number-pad" maxLength={7} />
      <Field label="Minimum server failures" value={failures} onChangeText={setFailures} keyboardType="number-pad" maxLength={7} />
      <Field label="Failure rate limit (%)" value={percent} onChangeText={setPercent} keyboardType="decimal-pad" maxLength={6} />
      <P muted>The alert appears when all three limits are met. Rejected requests (4xx) are counted apart from server failures (5xx).</P>
      <Button label="Save alert settings" onPress={save} busy={busy} />
      <Notice text={note} />
    </>
  );
}

type Assignment = { id: string; version: number; plan_key: string; starts_at: string; ends_at: string };
type Plan = { key: string; name: string; version: number };

function PlanAssignment({ workspaceId }: { workspaceId: string }) {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [selected, setSelected] = useState("demo");
  const [days, setDays] = useState("30");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    setPlans(null);
    Promise.all([api<Plan[]>("/plans"), api<Assignment | null>(`/admin/workspaces/${workspaceId}/plan`)])
      .then(([catalog, current]) => {
        setPlans(catalog);
        setAssignment(current);
        setSelected(current?.plan_key ?? "demo");
      })
      .catch((cause) => setNote(why(cause, "Local plans could not be loaded.")));
  }, [workspaceId, tick]);

  async function assign() {
    if (!WHOLE.test(days) || Number(days) < 1 || Number(days) > 366) return setNote("Choose 1 to 366 days.");
    setBusy(true);
    setNote("");
    const start = new Date();
    try {
      const result = await api<Assignment>(`/admin/workspaces/${workspaceId}/plan`, {
        method: "PUT",
        body: {
          expected_version: assignment?.version ?? 0,
          plan_key: selected,
          starts_at: start.toISOString(),
          ends_at: new Date(start.getTime() + Number(days) * 86400000).toISOString(),
        },
      });
      setAssignment(result);
      setNote("Local allowance assigned. No payment or subscription was created.");
    } catch (cause) {
      setNote(why(cause, "The assignment could not be saved. Reload before retrying."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Disclosure title="Assign a local allowance">
      <P muted>Administrator-controlled capacity only. There are no prices, payments or subscriptions.</P>
      {assignment ? <Line label={`Current: ${assignment.plan_key} (version ${assignment.version})`} value={`${when(assignment.starts_at)} – ${when(assignment.ends_at)}`} /> : null}
      {!plans ? (
        note ? null : <Loading label="Loading available plans…" />
      ) : (
        <>
          <Pick label="Local plan" value={plans.find((p) => p.key === selected)?.name ?? selected} options={plans.map((p) => p.name)} onChange={(n) => setSelected(plans.find((p) => p.name === n)?.key ?? selected)} />
          <Field label="Days from now (1–366)" value={days} onChangeText={setDays} keyboardType="number-pad" maxLength={3} />
          <P muted>This starts a new explicit period. Existing events within it count toward the allowance. No automatic renewal.</P>
          <Button label="Assign local allowance" onPress={assign} busy={busy} />
        </>
      )}
      <Notice text={note} />
      <Button kind="ghost" label="Reload assignment" onPress={() => { setNote(""); setTick((n) => n + 1); }} disabled={busy} />
    </Disclosure>
  );
}

function SupportQueue() {
  const [status, setStatus] = useState("open");
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [staff, setStaff] = useState<{ id: string; email: string }[]>([]);
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [reply, setReply] = useState("");
  const [nextStatus, setNextStatus] = useState("");
  const [priority, setPriority] = useState("normal");
  const [assignee, setAssignee] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = () =>
    api<{ tickets: Ticket[] }>(`/admin/support-tickets?limit=50${status === "all" ? "" : `&status=${status}`}`)
      .then((r) => setTickets(r.tickets))
      .catch((cause) => setError(why(cause, "Could not load the support queue.")));
  useEffect(() => {
    setTickets(null);
    load();
  }, [status]);
  useEffect(() => {
    api<{ staff: { id: string; email: string }[] }>("/admin/staff")
      .then((r) => setStaff(r.staff))
      .catch(() => undefined);
  }, []);

  const path = (t: Ticket) => `/admin/workspaces/${t.workspace_id}/support-tickets/${t.id}`;
  function show(value: TicketDetail) {
    setDetail(value);
    setNextStatus(value.ticket.status);
    setPriority(value.ticket.priority);
    setAssignee(value.ticket.assignee_id ?? "");
    setNote("");
    setReply("");
  }
  async function act(task: () => Promise<TicketDetail>) {
    setBusy(true);
    setError("");
    try {
      show(await task());
      load();
    } catch (cause) {
      setError(why(cause, "That did not work."));
    } finally {
      setBusy(false);
    }
  }

  if (detail) {
    const t = detail.ticket;
    const resolved = t.status === "resolved";
    return (
      <>
        <Receipt title={t.subject} kicker={`${human(t.category)} · version ${t.version}`} stamp={human(t.status)}>
          <P>{t.description}</P>
          {detail.diagnostics ? (
            <Line label="Linked job" value={`${human(detail.diagnostics.status)}${detail.diagnostics.failure_code ? ` · ${human(detail.diagnostics.failure_code)}` : ""}`} />
          ) : null}
        </Receipt>
        {detail.events.map((e) => (
          <View key={e.id} style={{ gap: space(1), paddingVertical: space(2), borderBottomWidth: 1, borderBottomColor: color.border }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={s.listTitle}>{e.actor_role === "staff" ? "Staff" : "Requester"}</Text>
              <Stamp label={human(e.status)} tone="muted" />
            </View>
            {e.body ? <P>{e.body}</P> : null}
            <Text style={s.meta}>
              {human(e.kind).toUpperCase()} · {e.priority.toUpperCase()} · {when(e.created_at).toUpperCase()}
            </Text>
          </View>
        ))}
        <Notice tone="error" text={error} />
        {resolved ? (
          <Button kind="secondary" label="Reopen request" busy={busy} onPress={() => act(() => api<TicketDetail>(`${path(t)}/reopen`, { body: { expected_version: t.version, body: "" } }))} />
        ) : (
          <>
            <Field label="Reply to the requester" value={reply} onChangeText={setReply} multiline maxLength={4000} />
            <Button
              label="Send reply"
              busy={busy}
              disabled={!reply.trim()}
              onPress={() => act(() => api<TicketDetail>(`${path(t)}/messages`, { body: { body: reply.trim(), expected_version: t.version } }))}
            />
            <Disclosure title="Triage this request">
              <Pick label="Status" value={nextStatus} options={STATUSES} onChange={setNextStatus} />
              <Choice label="Priority" value={priority} onChange={setPriority} options={[["normal", "Normal"], ["high", "High"]]} />
              <Pick
                label="Assignee"
                value={staff.find((m) => m.id === assignee)?.email ?? "Unassigned"}
                options={["Unassigned", ...staff.map((m) => m.email)]}
                onChange={(label) => setAssignee(staff.find((m) => m.email === label)?.id ?? "")}
              />
              <Field label="Note (the requester can read it)" value={note} onChangeText={setNote} multiline maxLength={4000} />
              <Button
                kind="secondary"
                label="Save triage"
                busy={busy}
                onPress={() =>
                  act(() =>
                    api<TicketDetail>(path(t), {
                      method: "PATCH",
                      body: { expected_version: t.version, status: nextStatus, priority, assignee_id: assignee || null, body: note.trim() },
                    }),
                  )
                }
              />
            </Disclosure>
          </>
        )}
        <Button kind="ghost" label="‹ Back to the queue" onPress={() => setDetail(null)} />
      </>
    );
  }

  return (
    <>
      <Pick label="Status" value={status} options={["all", ...STATUSES]} onChange={setStatus} />
      <Notice tone="error" text={error} />
      {!tickets ? (
        <Loading label="Loading the support queue…" />
      ) : !tickets.length ? (
        <Empty title="Nothing in this queue" />
      ) : (
        tickets.map((t) => (
          <ListItem
            key={t.id}
            title={t.subject}
            meta={`${human(t.status).toUpperCase()} · ${t.priority.toUpperCase()} · ${when(t.updated_at).toUpperCase()}`}
            onPress={() => act(() => api<TicketDetail>(path(t)))}
          />
        ))
      )}
    </>
  );
}
