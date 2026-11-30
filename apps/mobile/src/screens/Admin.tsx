/* Use case: The staff-only operations console on the phone.
What it does: Checks the person's staff role, then lets staff admins search workspace metadata and job health and acknowledge or resolve incidents, and lets support staff work the support queue (read, reply, change status/priority/assignee, reopen); others see a polite staff-only notice. */

import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { api } from "../api";
import { useNav } from "../nav";
import { color, space } from "../theme";
import { Button, Choice, Disclosure, Empty, Field, Line, ListItem, Loading, Notice, P, Pick, Receipt, Screen, Stamp, s, when, why } from "../ui";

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
  const [report, setReport] = useState<{ incidents: Incident[]; collector: Collector } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () =>
    api<{ incidents: Incident[]; collector: Collector }>(`/admin/incidents?status=${filter}`)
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
          <P muted>Alert thresholds are edited on the website.</P>
        </>
      )}
    </>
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
          <View key={e.id} style={{ gap: space(1), paddingVertical: space(2), borderBottomWidth: 1, borderBottomColor: color.line }}>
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
