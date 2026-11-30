/* Use case: Workspace pages of the phone app: private memory and activity history.
What it does: Shows and edits the user's private agent memory, and lists and filters audited workspace actions page by page from the live API. */

import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { api } from "../api";
import { useNav } from "../nav";
import { color, font, space } from "../theme";
import { Button, Card, Chip, Disclosure, Empty, ErrorText, Field, ListItem, Loading, P, Screen, s, when, why } from "../ui";

type Memory = {
  version: number;
  role: string;
  focus: string;
  explanation_style: "concise" | "step_by_step";
  profile: { preferred_name: string; answers: Record<string, unknown> };
};

export function MemoryScreen() {
  const nav = useNav();
  const path = `/workspaces/${nav.workspaceId}/agent-memory`;
  const [memory, setMemory] = useState<Memory | null>(null);
  const [role, setRole] = useState("");
  const [focus, setFocus] = useState("");
  const [style, setStyle] = useState<Memory["explanation_style"]>("concise");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () =>
    api<Memory>(path)
      .then((m) => {
        setMemory(m);
        setRole(m.role);
        setFocus(m.focus);
        setStyle(m.explanation_style);
      })
      .catch((e) => setNote(e.message));

  useEffect(() => {
    load();
  }, [path]);

  async function save() {
    if (!memory) return;
    setBusy(true);
    setNote("");
    try {
      await api(path, { method: "PUT", body: { expected_version: memory.version, role: role.trim(), focus: focus.trim(), explanation_style: style } });
      await load();
      setNote("Saved. Future answers will use this.");
    } catch (cause) {
      setNote(cause instanceof Error ? cause.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  async function forget() {
    setBusy(true);
    try {
      await api(path, { method: "DELETE" });
      await load();
      setNote("Forgotten. Old answers stay as they were.");
    } catch (cause) {
      setNote(cause instanceof Error ? cause.message : "Could not forget.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen kicker="Private to you" title="My memory" onBack={nav.back}>
      {!memory ? (
        <Loading label="Loading memory" />
      ) : (
        <>
          <P muted>Osalytix uses this only to word answers for you — never to change numbers.</P>
          <Field label="Your role" value={role} onChangeText={setRole} maxLength={300} placeholder="e.g. Farm manager" />
          <Field label="What you focus on" value={focus} onChangeText={setFocus} maxLength={500} multiline placeholder="e.g. Water use and crop yield" />
          <Text style={s.label}>How should answers be explained?</Text>
          <View style={s.row}>
            <Chip label="Short and clear" active={style === "concise"} onPress={() => setStyle("concise")} />
            <Chip label="Step by step" active={style === "step_by_step"} onPress={() => setStyle("step_by_step")} />
          </View>
          <Button label="Save" onPress={save} busy={busy} />
          {note ? <P muted>{note}</P> : null}
          {memory.profile.preferred_name ? (
            <Card>
              <Text style={s.muted}>Name Osalytix uses</Text>
              <Text style={{ fontFamily: font.serif, fontSize: 20, color: color.ink }}>{memory.profile.preferred_name}</Text>
            </Card>
          ) : null}
          <Button kind="secondary" label="Redo the get-to-know-you questions" onPress={() => nav.push({ name: "profile" })} />
          <Button kind="ghost" label="Forget my memory" onPress={forget} disabled={busy} />
        </>
      )}
    </Screen>
  );
}

type Event = { id: string; actor_id: string; action: string; resource_type: string; resource_id: string; created_at: string };
type Page = { events: Event[]; next_cursor: string | null };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function AuditScreen() {
  const nav = useNav();
  const [events, setEvents] = useState<Event[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [action, setAction] = useState("");
  const [resource, setResource] = useState("");
  const [from, setFrom] = useState("");
  const [through, setThrough] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load(cursor?: string) {
    if ((from && !DAY.test(from)) || (through && !DAY.test(through))) return setError("Write dates as YYYY-MM-DD.");
    const params = new URLSearchParams({ limit: "25" });
    if (search.trim()) params.set("q", search.trim());
    if (action.trim()) params.set("action", action.trim());
    if (resource.trim()) params.set("resource_type", resource.trim());
    if (from) params.set("since", `${from}T00:00:00Z`);
    if (through) params.set("until", `${through}T23:59:59.999999Z`);
    if (cursor) params.set("cursor", cursor);
    setBusy(true);
    setError("");
    try {
      const page = await api<Page>(`/workspaces/${nav.workspaceId}/audit-history?${params}`);
      setEvents((old) => (cursor && old ? [...old, ...page.events] : page.events));
      setNext(page.next_cursor);
    } catch (cause) {
      setError(why(cause, "Could not load activity."));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    load();
  }, [nav.workspaceId]);

  return (
    <Screen kicker="Workspace" title="Activity history" onBack={nav.back}>
      <Disclosure title="Filter activity">
        <Field label="Search" value={search} onChangeText={setSearch} placeholder="Action, resource type or ID" maxLength={80} autoCapitalize="none" />
        <Field label="Action" value={action} onChangeText={setAction} placeholder="e.g. upload.created" maxLength={50} autoCapitalize="none" />
        <Field label="Resource type" value={resource} onChangeText={setResource} placeholder="e.g. upload" maxLength={30} autoCapitalize="none" />
        <Field label="From (YYYY-MM-DD)" value={from} onChangeText={setFrom} maxLength={10} keyboardType="numbers-and-punctuation" />
        <Field label="Through (YYYY-MM-DD)" value={through} onChangeText={setThrough} maxLength={10} keyboardType="numbers-and-punctuation" />
        <Button label="Apply filters" onPress={() => load()} busy={busy} />
      </Disclosure>
      <ErrorText text={error} />
      {!events && !error ? <Loading label="Loading activity…" /> : null}
      {events?.length === 0 ? <Empty title="Nothing here yet." text="No visible events match these filters." /> : null}
      <P muted>Times use your phone's time zone. Other people's private actions stay private.</P>
      {events?.map((e) => (
        <ListItem key={e.id} title={e.action.replace(/[._]/g, " ")} hint={`${e.resource_type} · ${e.resource_id}`} meta={`${when(e.created_at)} · ACTOR ${e.actor_id.slice(0, 8)}`} />
      ))}
      {next ? <Button kind="secondary" label="Show older activity" onPress={() => load(next)} busy={busy} /> : null}
    </Screen>
  );
}
