/* Use case: Workspace settings on the phone: which workspace is open, who is in it and who may use each dataset.
What it does: Lists and switches workspaces, creates one, accepts an invitation link, lets owners/admins remove members, owners change the seat limit and check an invited account ID, and lets owners edit per-person dataset access rules with versioned saves. */

import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { api } from "../api";
import { useNav } from "../nav";
import { color, font, space } from "../theme";
import {
  Button,
  Card,
  Choice,
  Disclosure,
  Field,
  H,
  Kicker,
  ListItem,
  Loading,
  Notice,
  P,
  Pick,
  Screen,
  Stamp,
  Toggle,
  why,
} from "../ui";

type Workspace = { id: string; name: string; seat_limit: number };
type Member = { user_id: string; email: string; role: string };
type Invitation = { id: string; email: string; role: string; status: string; expires_at: string };
type Condition = { column: string; operator: string; value: string };
type Grant = { user_id: string; columns: string[] | null; conditions: Condition[] };
type Policy = {
  version: number;
  enabled: boolean;
  grants: Grant[];
  columns: { name: string; type: string }[];
  members: { user_id: string; role: string; display_name: string }[];
};
const OPERATORS: Record<string, string> = { eq: "equals", ne: "does not equal", lt: "is less than", lte: "is at most", gt: "is greater than", gte: "is at least" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function WorkspacesScreen() {
  const nav = useNav();
  const wid = nav.workspaceId;
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [me, setMe] = useState<{ id: string } | null>(null);
  const [name, setName] = useState("");
  const [seats, setSeats] = useState("3");
  const [link, setLink] = useState("");
  const [limit, setLimit] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = async () => {
    const [all, people, user] = await Promise.all([
      api<Workspace[]>("/workspaces"),
      api<Member[]>(`/workspaces/${wid}/members`),
      api<{ id: string }>("/auth/me"),
    ]);
    setWorkspaces(all);
    setMembers(people);
    setMe(user);
    setLimit(String(all.find((w) => w.id === wid)?.seat_limit ?? ""));
    api<Invitation[]>(`/workspaces/${wid}/invitations`).then(setInvitations).catch(() => setInvitations([]));
  };
  useEffect(() => {
    load().catch((cause) => setError(why(cause, "Could not load your workspaces.")));
  }, [wid]);

  async function act(task: () => Promise<void>, done?: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await task();
      if (done) setMessage(done);
    } catch (cause) {
      setError(why(cause, "That did not work."));
    } finally {
      setBusy(false);
    }
  }

  const current = workspaces?.find((w) => w.id === wid);
  const role = members.find((m) => m.user_id === me?.id)?.role;
  const manager = role === "owner" || role === "admin";
  const now = Date.now();

  return (
    <Screen kicker="Workspace" title="Workspaces & access" onBack={nav.back}>
      <Notice tone="error" text={error} />
      <Notice tone="success" text={message} />
      {!workspaces ? (
        error ? null : <Loading label="Loading your workspaces…" />
      ) : (
        <>
          <Kicker>Your workspaces</Kicker>
          {workspaces.map((w) => (
            <ListItem
              key={w.id}
              title={w.name}
              meta={`${w.seat_limit} SEATS${w.id === wid ? " · OPEN NOW" : ""}`}
              onPress={w.id === wid ? undefined : () => nav.switchWorkspace(w.id)}
              right={w.id === wid ? <Stamp label="Open" /> : undefined}
            />
          ))}
          <Disclosure title="Create a workspace">
            <Field label="Workspace name" value={name} onChangeText={setName} maxLength={100} />
            <Field label="Seat limit (3–50)" value={seats} onChangeText={setSeats} keyboardType="number-pad" maxLength={2} />
            <Button
              label="Create workspace"
              busy={busy}
              disabled={!name.trim() || !(Number(seats) >= 3 && Number(seats) <= 50)}
              onPress={() =>
                act(async () => {
                  const made = await api<Workspace>("/workspaces", { body: { name: name.trim(), seat_limit: Number(seats) } });
                  setName("");
                  nav.switchWorkspace(made.id);
                })
              }
            />
          </Disclosure>
          <Disclosure title="Have an invitation?">
            <Field label="Invitation link" value={link} onChangeText={setLink} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
            <Button
              label="Accept invitation"
              busy={busy}
              disabled={!link.trim()}
              onPress={() =>
                act(async () => {
                  const target = link.match(/[?&]workspace=([^&#]+)/)?.[1] ?? "";
                  const invitation = link.match(/[?&]invitation=([^&#]+)/)?.[1] ?? "";
                  if (!UUID.test(target) || !UUID.test(invitation)) throw new Error("The link is missing valid invitation details.");
                  await api(`/workspaces/${target}/invitations/${invitation}/accept`, { method: "POST" });
                  setLink("");
                  nav.switchWorkspace(target);
                })
              }
            />
          </Disclosure>

          {current ? (
            <>
              <H>Team · {current.name}</H>
              <P muted>
                {members.length} active members · {current.seat_limit} seats. Pending invitations reserve seats until they expire or are revoked.
              </P>
              {members.map((m) => (
                <ListItem
                  key={m.user_id}
                  title={m.email}
                  meta={m.role.toUpperCase()}
                  right={
                    manager && m.role !== "owner" && (role === "owner" || m.role !== "admin") ? (
                      <Button
                        kind="ghost"
                        label="Remove"
                        disabled={busy}
                        onPress={() =>
                          act(async () => {
                            await api(`/workspaces/${wid}/members/${m.user_id}`, { method: "DELETE" });
                            setMembers(await api<Member[]>(`/workspaces/${wid}/members`));
                          }, "Member removed. The seat is available.")
                        }
                      />
                    ) : undefined
                  }
                />
              ))}
              {role === "owner" ? (
                <Disclosure title="Update seat limit">
                  <Field label="Seat limit (3–50)" value={limit} onChangeText={setLimit} keyboardType="number-pad" maxLength={2} />
                  <Button
                    label="Save seat limit"
                    busy={busy}
                    disabled={!(Number(limit) >= 3 && Number(limit) <= 50)}
                    onPress={() =>
                      act(async () => {
                        await api(`/workspaces/${wid}/seats`, { method: "PATCH", body: { seat_limit: Number(limit) } });
                        setWorkspaces(await api<Workspace[]>("/workspaces"));
                      }, "Seat limit updated.")
                    }
                  />
                </Disclosure>
              ) : null}
              {manager
                ? invitations
                    .filter((i) => i.status === "pending" && Date.parse(i.expires_at) > now)
                    .map((i) => <IdentityApproval key={i.id} workspaceId={wid} invitation={i} />)
                : null}
              {role === "owner" ? <DatasetAccess workspaceId={wid} /> : null}
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}

function IdentityApproval({ workspaceId, invitation }: { workspaceId: string; invitation: Invitation }) {
  const [account, setAccount] = useState("");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; tone: "success" | "error" } | null>(null);
  return (
    <Disclosure title={`Check the account for ${invitation.email}`}>
      <P muted>Ask your teammate for their account ID from Sign-in & security. Check it with the intended person before approving. This does not verify their mailbox.</P>
      <Field label="Invited account ID" value={account} onChangeText={setAccount} maxLength={36} autoCapitalize="none" autoCorrect={false} style={{ fontFamily: font.mono }} />
      <Toggle label="I checked this exact account ID with the intended teammate." value={checked} onChange={setChecked} />
      <Button
        kind="secondary"
        label={`Approve account for ${invitation.email}`}
        busy={busy}
        disabled={!account.trim() || !checked}
        onPress={async () => {
          setBusy(true);
          setNote(null);
          try {
            await api(`/workspaces/${workspaceId}/invitations/${invitation.id}/identity-approval`, {
              body: { account_id: account.trim(), identity_checked: checked },
            });
            setNote({ text: "Account approved for this invitation. Your teammate can now accept the invitation link.", tone: "success" });
          } catch (cause) {
            setNote({ text: why(cause, "Could not approve this account."), tone: "error" });
          } finally {
            setBusy(false);
          }
        }}
      />
      {note ? <Notice text={note.text} tone={note.tone} /> : null}
    </Disclosure>
  );
}

function DatasetAccess({ workspaceId }: { workspaceId: string }) {
  const [datasets, setDatasets] = useState<{ id: string; name: string }[] | null>(null);
  const [datasetId, setDatasetId] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ datasets: { id: string; name: string }[] }>(`/workspaces/${workspaceId}/dataset-access`)
      .then((r) => setDatasets(r.datasets))
      .catch((cause) => setError(why(cause, "Could not load your datasets.")));
  }, [workspaceId]);
  return (
    <>
      <Kicker>Workspace owner</Kicker>
      <H>Who can use this data?</H>
      <P muted>Choose a dataset, then give each person the rows and fields they need. Changes take effect only when you save.</P>
      <Notice tone="error" text={error} />
      {!datasets ? (
        error ? null : <Loading label="Loading datasets…" />
      ) : !datasets.length ? (
        <P muted>Upload a file before setting dataset access.</P>
      ) : (
        <Pick
          label="Dataset to manage"
          value={datasets.find((d) => d.id === datasetId)?.name ?? ""}
          options={datasets.map((d) => d.name)}
          onChange={(label) => setDatasetId(datasets.find((d) => d.name === label)?.id ?? "")}
        />
      )}
      {datasetId ? <PolicyEditor key={datasetId} root={`/workspaces/${workspaceId}/datasets/${datasetId}/access-policy`} /> : null}
    </>
  );
}

function PolicyEditor({ root }: { root: string }) {
  const [saved, setSaved] = useState<Policy | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const accept = (value: Policy) => {
    setSaved(value);
    setEnabled(value.enabled);
    setGrants(value.grants);
    setError("");
    setConflict(false);
  };
  const loadSaved = () =>
    api<Policy>(root)
      .then(accept)
      .catch((cause) => setError(why(cause, "Could not load access settings.")));
  useEffect(() => {
    loadSaved();
  }, [root]);

  async function save() {
    if (!saved || busy || conflict) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      accept(await api<Policy>(root, { method: "PUT", body: { expected_version: saved.version, enabled, grants } }));
      setMessage("Access saved. These rules now apply to this dataset.");
    } catch (cause) {
      const status = (cause as { status?: number }).status;
      setConflict(status === 409);
      setError(
        status === 409
          ? "Someone changed access while you were editing. Your draft is still shown. Reload the saved rules before editing again."
          : why(cause, "Could not save access. Your draft is still here."),
      );
    } finally {
      setBusy(false);
    }
  }

  if (!saved) return error ? <Notice tone="error" text={error} /> : <Loading label="Loading access rules…" />;
  const changed = enabled !== saved.enabled || JSON.stringify(grants) !== JSON.stringify(saved.grants);
  const change = (index: number, value: Grant) => {
    setGrants((all) => all.map((g, i) => (i === index ? value : g)));
    setMessage("");
  };
  const remaining = saved.members.filter((m) => !grants.some((g) => g.user_id === m.user_id));

  return (
    <View style={{ gap: space(3) }}>
      <Notice tone="error" text={error} />
      {conflict ? <Button kind="secondary" label="Reload saved rules" onPress={loadSaved} disabled={busy} /> : null}
      <Notice tone="success" text={message} />
      <Choice
        label="Access mode"
        value={enabled ? "people" : "workspace"}
        onChange={(v) => {
          setEnabled(v === "people");
          setMessage("");
        }}
        options={[
          ["workspace", "Workspace access"],
          ["people", "Each person"],
        ]}
      />
      <P muted>{enabled ? "Only people with a rule below can use this dataset." : "Existing workspace permissions apply."}</P>
      {enabled ? (
        <>
          <Notice text="Anyone without a rule, including you, will lose access to this dataset. As the owner, you can still manage these rules here. All row conditions in a rule must match." />
          {grants.map((grant, index) => {
            const member = saved.members.find((m) => m.user_id === grant.user_id);
            const label = member ? member.display_name || "Workspace member" : "Former member";
            return (
              <Card key={grant.user_id}>
                <Text style={[{ fontFamily: font.serif, fontSize: 18, color: color.text }]}>{label}</Text>
                <Text style={{ fontFamily: font.mono, fontSize: 11, color: color.textMuted }}>
                  {grant.columns === null ? "ALL FIELDS" : `${grant.columns.length} FIELDS`} ·{" "}
                  {grant.conditions.length ? `${grant.conditions.length} ROW CONDITION${grant.conditions.length === 1 ? "" : "S"}` : "ALL ROWS"}
                </Text>
                <Toggle
                  label="Share all fields"
                  value={grant.columns === null}
                  onChange={(all) => change(index, { ...grant, columns: all ? null : saved.columns.map((c) => c.name) })}
                />
                {grant.columns !== null ? (
                  <Disclosure title="Fields to share">
                    {saved.columns.map((c) => (
                      <Toggle
                        key={c.name}
                        label={c.name}
                        value={grant.columns!.includes(c.name)}
                        onChange={(on) =>
                          change(index, { ...grant, columns: on ? [...grant.columns!, c.name] : grant.columns!.filter((v) => v !== c.name) })
                        }
                      />
                    ))}
                  </Disclosure>
                ) : null}
                {grant.columns?.length === 0 ? <Notice tone="error" text="Choose at least one field, or remove this person's rule." /> : null}
                <Text style={[{ fontWeight: "700", color: color.text, marginTop: space(2) }]}>Rows to share</Text>
                {grant.conditions.length === 0 ? <P muted>All rows are shared. Add a condition to limit them.</P> : null}
                {grant.conditions.map((condition, position) => {
                  const update = (value: Condition) =>
                    change(index, { ...grant, conditions: grant.conditions.map((old, row) => (row === position ? value : old)) });
                  const type = saved.columns.find((c) => c.name === condition.column)?.type;
                  return (
                    <View key={position} style={{ gap: space(2), paddingVertical: space(2), borderTopWidth: 1, borderTopColor: color.border }}>
                      <Pick label="Field" value={condition.column} options={saved.columns.map((c) => c.name)} onChange={(column) => update({ ...condition, column, value: "" })} />
                      <Pick
                        label="Condition"
                        value={OPERATORS[condition.operator]}
                        options={Object.values(OPERATORS)}
                        onChange={(text) => update({ ...condition, operator: Object.keys(OPERATORS).find((k) => OPERATORS[k] === text) ?? "eq" })}
                      />
                      {type === "boolean" ? (
                        <Pick label="Value" value={condition.value} options={["true", "false"]} onChange={(value) => update({ ...condition, value })} />
                      ) : (
                        <Field label="Value" value={condition.value} onChangeText={(value) => update({ ...condition, value })} maxLength={200} />
                      )}
                      <Button
                        kind="ghost"
                        label="Remove condition"
                        onPress={() => change(index, { ...grant, conditions: grant.conditions.filter((_, row) => row !== position) })}
                      />
                    </View>
                  );
                })}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space(2) }}>
                  <Button
                    kind="secondary"
                    label="Add row condition"
                    disabled={grant.conditions.length >= 12 || !saved.columns.length}
                    onPress={() => change(index, { ...grant, conditions: [...grant.conditions, { column: saved.columns[0].name, operator: "eq", value: "" }] })}
                  />
                  <Button kind="ghost" label="Remove this person" onPress={() => setGrants((all) => all.filter((_, i) => i !== index))} />
                </View>
              </Card>
            );
          })}
          {remaining.length && grants.length < 50 ? (
            <Pick
              label="Add a person"
              value=""
              options={remaining.map((m) => m.display_name || m.user_id)}
              onChange={(label) => {
                const member = remaining.find((m) => (m.display_name || m.user_id) === label);
                if (member) setGrants((all) => [...all, { user_id: member.user_id, columns: null, conditions: [] }]);
              }}
            />
          ) : null}
        </>
      ) : null}
      <Button
        label={busy ? "Saving…" : "Save access rules"}
        onPress={save}
        busy={busy}
        disabled={conflict || !changed || (enabled && grants.some((g) => g.columns?.length === 0))}
      />
      <P muted>{changed ? "You have unsaved changes." : "No unsaved changes."}</P>
    </View>
  );
}
