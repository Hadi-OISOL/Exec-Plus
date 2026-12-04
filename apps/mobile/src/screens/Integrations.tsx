/* Use case: Private integrations for workspace owners on the phone: read-only API keys, embedded dashboards and signed notifications.
What it does: Creates, lists and revokes scoped keys and one-use embeds, creates/rotates/deletes webhooks and shows their recent deliveries; new secrets are shown once on screen and never stored or logged. */

import { useEffect, useState } from "react";
import { Share, Text, View } from "react-native";
import { api, SITE } from "../api";
import { useNav } from "../nav";
import { color, font, space } from "../theme";
import { Button, Choice, Disclosure, Empty, Field, ListItem, Loading, Notice, P, Pick, Receipt, Screen, Toggle, why } from "../ui";

type Key = { id: string; name: string; operations: string[]; expires_at: string; revoked_at: string | null };
type Grant = { id: string; host_origin: string; expires_at: string; session_expires_at: string | null; revoked_at: string | null };
type Subscription = { id: string; destination: string; event_types: string[]; revoked_at: string | null };
type HookState = { subscriptions: Subscription[]; enabled: boolean; allowed_origins: string[]; capacity_limited: boolean; last_failure: string | null };
type Board = { id: string; name: string; shared: boolean; pins: string[] };
type Delivery = { event: { id: string; kind: string }; status: string; attempts: number; last_status: number | null };

const OPERATIONS: [string, string][] = [
  ["profile:read", "Read file structure"],
  ["rows:read", "Read allowed rows"],
  ["query:read", "Calculate confirmed measures"],
  ["boards:read", "Read shared dashboards"],
  ["studies:read", "Read saved studies"],
  ["forecasts:read", "Read my saved forecasts"],
  ["analyses:read", "Read my saved analyses"],
  ["jobs:read", "Read my request status"],
];
const EVENTS: [string, string][] = [
  ["job.succeeded", "My completed questions"],
  ["job.failed", "My failed questions"],
  ["refresh.accepted", "My accepted refreshes"],
];
const EXPIRY = [["86400", "1 day"], ["604800", "7 days"], ["2592000", "30 days"]] as const;
const utc = (value: string) => `${value.slice(0, 19).replace("T", " ")} UTC`;

export function IntegrationsScreen() {
  const nav = useNav();
  const root = `/workspaces/${nav.workspaceId}`;
  const [keys, setKeys] = useState<Key[]>([]);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [hooks, setHooks] = useState<HookState | null>(null);
  const [datasets, setDatasets] = useState<{ id: string; name: string }[]>([]);
  const [boards, setBoards] = useState<Board[]>([]);
  const [tab, setTab] = useState<"keys" | "embeds" | "hooks">("keys");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [secret, setSecret] = useState<{ label: string; value: string } | null>(null);
  const [deliveries, setDeliveries] = useState<Delivery[] | null>(null);
  const [name, setName] = useState("");
  const [datasetId, setDatasetId] = useState("");
  const [extra, setExtra] = useState<string[]>([]);
  const [operations, setOperations] = useState<string[]>(["profile:read"]);
  const [expiry, setExpiry] = useState<(typeof EXPIRY)[number][0]>("86400");
  const [boardId, setBoardId] = useState("");
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [events, setEvents] = useState<string[]>(["job.succeeded"]);

  async function read() {
    const [k, g, h, c, b] = await Promise.all([
      api<Key[]>(`${root}/integrations/keys`),
      api<Grant[]>(`${root}/integrations/embeds`),
      api<HookState>(`${root}/integrations/webhooks`),
      api<{ datasets: { id: string; name: string }[] }>(`${root}/dataset-access`),
      api<Board[]>(`${root}/study-boards`),
    ]);
    setKeys(k);
    setGrants(g);
    setHooks(h);
    setDatasets(c.datasets);
    setBoards(b.filter((v) => v.shared && v.pins.length));
  }
  useEffect(() => {
    read()
      .catch((cause) => setError(why(cause, "Integration settings could not load. Only the workspace owner can manage them.")))
      .finally(() => setLoading(false));
  }, [root]);

  async function action(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    let completed = false;
    try {
      await work();
      completed = true;
      await read();
    } catch (cause) {
      const detail = why(cause, "Please try again.");
      setError(completed ? `The action completed, but the updated list could not load. ${detail}` : detail);
    } finally {
      setBusy(false);
    }
  }

  const toggle = (list: string[], value: string, on: boolean) => (on ? [...list, value] : list.filter((v) => v !== value));
  const datasetPick = (
    <Pick
      label="Integration dataset"
      value={datasets.find((d) => d.id === datasetId)?.name ?? ""}
      options={datasets.map((d) => d.name)}
      onChange={(label) => setDatasetId(datasets.find((d) => d.name === label)?.id ?? "")}
    />
  );

  return (
    <Screen kicker="Workspace owner" title="Connect your own tools" onBack={nav.back}>
      <P muted>Choose exactly what another tool can read. Saved row and field permissions still apply.</P>
      <Choice
        label="Integration type"
        value={tab}
        onChange={(next) => {
          setTab(next);
          setDeliveries(null);
        }}
        options={[
          ["keys", "API keys"],
          ["embeds", "Embeds"],
          ["hooks", "Notifications"],
        ]}
      />
      <Notice tone="error" text={error} />
      {secret ? (
        <Receipt title={secret.label} stamp="Shown once" stampTone="danger">
          <P muted>Save this now. It is only shown here, and disappears when you leave or dismiss it. Keep it out of URLs and public source code.</P>
          <Text selectable style={{ fontFamily: font.mono, fontSize: 12, color: color.text, backgroundColor: color.bg, padding: space(3), borderRadius: 8 }}>
            {secret.value}
          </Text>
          <Button kind="secondary" label="Copy or send it" onPress={() => Share.share({ message: secret.value }).catch(() => undefined)} />
          <Button kind="ghost" label="I saved it — hide secret" onPress={() => setSecret(null)} />
        </Receipt>
      ) : null}
      {loading ? (
        <Loading label="Loading private integration settings…" />
      ) : tab === "keys" ? (
        <>
          <Disclosure title="Create a read-only key">
            <P muted>
              Keys use only your signed-in account and its current access. They cannot act as another member. They expire automatically and can be revoked at any time. Limit: 60 requests per minute.
            </P>
            <Field label="Key name" value={name} onChangeText={setName} maxLength={100} placeholder="My reporting tool" />
            {datasetPick}
            {datasets.length > 1 ? (
              <Disclosure title="Include other datasets used by this result">
                <P muted>A comparison or dashboard needs permission to every source it uses. Choose up to 20 datasets in total.</P>
                {datasets
                  .filter((d) => d.id !== datasetId)
                  .map((d) => (
                    <Toggle key={d.id} label={d.name} value={extra.includes(d.id)} onChange={(on) => setExtra(toggle(extra, d.id, on))} />
                  ))}
              </Disclosure>
            ) : null}
            <Text style={{ fontWeight: "700", color: color.text }}>Allow this tool to</Text>
            {OPERATIONS.map(([id, label]) => (
              <Toggle key={id} label={label} value={operations.includes(id)} onChange={(on) => setOperations(toggle(operations, id, on))} />
            ))}
            <Choice label="Key lifetime" value={expiry} onChange={setExpiry} options={EXPIRY} />
            <Button
              label="Create read-only key"
              busy={busy}
              disabled={!datasetId || !name.trim() || !operations.length}
              onPress={() =>
                action(async () => {
                  const value = await api<{ secret: string }>(`${root}/integrations/keys`, {
                    body: { name: name.trim(), dataset_ids: [...new Set([datasetId, ...extra])].slice(0, 20), operations, expires_seconds: Number(expiry) },
                  });
                  setName("");
                  setSecret({ label: "Read-only API key", value: value.secret });
                })
              }
            />
          </Disclosure>
          {!keys.length ? <Empty title="No keys yet" text="Create a key to let one of your tools read selected data." /> : null}
          {keys.map((k) => (
            <ListItem
              key={k.id}
              title={k.name}
              hint={k.operations.map((op) => OPERATIONS.find(([id]) => id === op)?.[1] ?? op).join(" · ")}
              meta={k.revoked_at ? "REVOKED" : `EXPIRES ${utc(k.expires_at)}`}
              right={
                k.revoked_at ? undefined : (
                  <Button kind="ghost" label="Revoke" disabled={busy} onPress={() => action(() => api(`${root}/integrations/keys/${k.id}`, { method: "DELETE" }))} />
                )
              }
            />
          ))}
        </>
      ) : tab === "embeds" ? (
        <>
          <Disclosure title="Share a private dashboard view">
            <P muted>
              The dashboard and all its studies must be shared in this workspace. The code opens once within 5 minutes, then works for 15 minutes. Changing sharing or permissions can stop access.
            </P>
            {boards.length ? (
              <Pick
                label="Shared dashboard"
                value={boards.find((b) => b.id === boardId)?.name ?? ""}
                options={boards.map((b) => b.name)}
                onChange={(label) => setBoardId(boards.find((b) => b.name === label)?.id ?? "")}
              />
            ) : (
              <P muted>Create a shared dashboard with shared studies first.</P>
            )}
            <Field
              label="Approved host origin"
              value={origin}
              onChangeText={setOrigin}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              placeholder="https://your-site.example"
              help="The exact site origin, without a page path or wildcard."
            />
            <Button
              label="Create embed code"
              busy={busy}
              disabled={!boardId || !origin.trim()}
              onPress={() =>
                action(async () => {
                  const value = await api<{ bootstrap_secret: string; grant: Grant }>(`${root}/integrations/embeds`, { body: { board_id: boardId, host_origin: origin.trim() } });
                  const frame = `${SITE}/embed/${value.grant.id}`;
                  const snippet = `<iframe id="execplus-board" src="${frame}" title="Private Osalytix dashboard" style="width:100%;height:800px;border:0"></iframe>\n<script>\nconst frame = document.getElementById("execplus-board");\nwindow.addEventListener("message", event => {\n  if (event.source !== frame.contentWindow || event.origin !== ${JSON.stringify(SITE)} || event.data?.type !== "execplus:ready" || event.data.grantId !== ${JSON.stringify(value.grant.id)}) return;\n  frame.contentWindow.postMessage({ type: "execplus:open", grantId: ${JSON.stringify(value.grant.id)}, secret: ${JSON.stringify(value.bootstrap_secret)} }, ${JSON.stringify(SITE)});\n});\n</script>`;
                  setSecret({ label: "One-use private embed code", value: snippet });
                })
              }
            />
          </Disclosure>
          {!grants.length ? <Empty title="No embeds yet" /> : null}
          {grants.map((g) => (
            <ListItem
              key={g.id}
              title={g.host_origin}
              meta={g.revoked_at ? "REVOKED" : `EXPIRES ${utc(g.session_expires_at ?? g.expires_at)}`}
              right={
                g.revoked_at ? undefined : (
                  <Button kind="ghost" label="Revoke" disabled={busy} onPress={() => action(() => api(`${root}/integrations/embeds/${g.id}`, { method: "DELETE" }))} />
                )
              }
            />
          ))}
        </>
      ) : (
        <>
          <Receipt title="Signed notifications">
            <P muted>Send a small status message when your question finishes or your refresh is accepted. Messages contain IDs and status, never answers or file data.</P>
            {!hooks?.enabled ? <P muted>An operator must configure an approved receiver and protected signing key before delivery can be enabled.</P> : null}
            {hooks?.last_failure ? <Notice text={`The delivery worker last reported a problem at ${utc(hooks.last_failure)}. Pending events can retry.`} /> : null}
            {hooks?.capacity_limited ? <Notice text="Delivery capacity is limited right now; events wait and retry." /> : null}
          </Receipt>
          {hooks?.enabled ? (
            <Disclosure title="Create a notification">
              {datasetPick}
              <Field label="Approved receiver URL" value={destination} onChangeText={setDestination} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
              <P muted>Approved origins: {hooks.allowed_origins.join(", ")}</P>
              <Text style={{ fontWeight: "700", color: color.text }}>Notify me about</Text>
              {EVENTS.map(([id, label]) => (
                <Toggle key={id} label={label} value={events.includes(id)} onChange={(on) => setEvents(toggle(events, id, on))} />
              ))}
              <Button
                label="Create notification"
                busy={busy}
                disabled={!datasetId || !destination.trim() || !events.length}
                onPress={() =>
                  action(async () => {
                    const value = await api<{ signing_secret: string }>(`${root}/integrations/webhooks`, {
                      body: { dataset_ids: [datasetId], event_types: events, destination: destination.trim() },
                    });
                    setSecret({ label: "Webhook signing secret (hex)", value: value.signing_secret });
                  })
                }
              />
            </Disclosure>
          ) : null}
          {hooks?.subscriptions.map((h) => (
            <View key={h.id} style={{ gap: space(1), paddingVertical: space(2), borderBottomWidth: 1, borderBottomColor: color.border }}>
              <Text style={{ fontSize: 15, fontWeight: "600", color: color.text }}>{h.destination}</Text>
              <Text style={{ fontFamily: font.mono, fontSize: 11, color: color.textMuted }}>{h.revoked_at ? "REVOKED" : h.event_types.join(" · ")}</Text>
              {!h.revoked_at ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space(2) }}>
                  <Button kind="ghost" label="Deliveries" disabled={busy} onPress={() => action(async () => setDeliveries(await api<Delivery[]>(`${root}/integrations/webhooks/${h.id}/deliveries`)))} />
                  <Button
                    kind="ghost"
                    label="Rotate secret"
                    disabled={busy}
                    onPress={() =>
                      action(async () => {
                        const value = await api<{ signing_secret: string }>(`${root}/integrations/webhooks/${h.id}/rotate`, { method: "POST" });
                        setSecret({ label: "New webhook signing secret (hex)", value: value.signing_secret });
                      })
                    }
                  />
                  <Button kind="ghost" label="Delete" disabled={busy} onPress={() => action(() => api(`${root}/integrations/webhooks/${h.id}`, { method: "DELETE" }))} />
                </View>
              ) : null}
            </View>
          ))}
          {deliveries ? (
            <Receipt title="Recent delivery attempts">
              {!deliveries.length ? <P muted>No matching events have been collected yet.</P> : null}
              {deliveries.map((d) => (
                <P key={d.event.id}>
                  {d.event.kind} · {d.status} · {d.attempts} attempts{d.last_status ? ` · HTTP ${d.last_status}` : ""}
                </P>
              ))}
            </Receipt>
          ) : null}
        </>
      )}
    </Screen>
  );
}
