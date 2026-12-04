/* Use case: Organizations, departments and saved company consolidation worksheets on the phone.
What it does: Lists organizations and opens their department workspaces, lets owners create an organization and group the current workspace as a department, builds new private consolidation worksheets step by step, and reopens saved ones with exact balances and PDF/Excel/CSV downloads. */

import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, downloadAndShare, MIME } from "../api";
import { useNav } from "../nav";
import { space } from "../theme";
import { ConsolidationWizard } from "./Consolidation";
import { Button, Disclosure, Empty, Field, H, Kicker, Line, ListItem, Loading, Notice, P, Pick, Receipt, Screen, Table, why } from "../ui";

type Organization = { id: string; name: string; owner_id: string; departments: { workspace_id: string; name: string }[] };
type Balance = { group_account: string; amount: string };
type Worksheet = {
  current: boolean;
  run: {
    id: string;
    name: string;
    organization_id: string;
    result: {
      reporting_currency: string;
      period_start: string;
      period_end: string;
      sign_convention: string;
      combined: Balance[];
      elimination_totals: Balance[];
      consolidated: Balance[];
      totals: Record<string, string>;
      contributions: { company_id: string; name: string; currency: string; source_total: string; translated_total: string; accounts: Balance[] }[];
      warnings: string[];
      limitation: string;
    };
  };
};

export function OrganizationsScreen() {
  const nav = useNav();
  const wid = nav.workspaceId;
  const [organizations, setOrganizations] = useState<Organization[] | null>(null);
  const [me, setMe] = useState("");
  const [owner, setOwner] = useState(false);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState("");
  const [department, setDepartment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    Promise.all([
      api<Organization[]>("/organizations"),
      api<{ id: string }>("/auth/me"),
      api<{ user_id: string; role: string }[]>(`/workspaces/${wid}/members`),
    ])
      .then(([orgs, user, members]) => {
        setOrganizations(orgs);
        setMe(user.id);
        setOwner(members.find((m) => m.user_id === user.id)?.role === "owner");
      })
      .catch((cause) => setError(why(cause, "Could not load organizations.")));
  }, [wid]);

  async function action(task: () => Promise<void>, done: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await task();
      setOrganizations(await api<Organization[]>("/organizations"));
      setMessage(done);
    } catch (cause) {
      setError(why(cause, "Could not organize workspaces."));
    } finally {
      setBusy(false);
    }
  }

  const mine = (organizations ?? []).filter((o) => o.owner_id === me);
  return (
    <Screen kicker="Workspace" title="Organization & departments" onBack={nav.back}>
      <P muted>Each department uses a separate workspace. Membership and invitations control access; grouping grants no extra data access.</P>
      <Notice tone="error" text={error} />
      <Notice tone="success" text={message} />
      {!organizations ? (
        error ? null : <Loading label="Loading organizations…" />
      ) : (
        <>
          {!organizations.length ? <Empty title="No organization yet" text="An owner can create one and group department workspaces under it." /> : null}
          {organizations.map((o) => (
            <Receipt key={o.id} title={o.name} kicker="Organization">
              {o.departments.map((d) => (
                <ListItem
                  key={d.workspace_id}
                  title={d.name}
                  meta={d.workspace_id === wid ? "Open now" : undefined}
                  onPress={d.workspace_id === wid ? undefined : () => nav.switchWorkspace(d.workspace_id)}
                />
              ))}
              {!o.departments.length ? <P muted>No departments yet.</P> : null}
            </Receipt>
          ))}
          {owner ? (
            <>
              <Disclosure title="Create an organization">
                <Field label="Organization name" value={name} onChangeText={setName} maxLength={100} />
                <Button
                  label="Create organization"
                  busy={busy}
                  disabled={!name.trim()}
                  onPress={() =>
                    action(async () => {
                      const made = await api<Organization>("/organizations", { body: { name: name.trim() } });
                      setSelected(made.id);
                      setName("");
                    }, "Organization created. Group your department workspace below.")
                  }
                />
              </Disclosure>
              <Disclosure title="Group this workspace as a department">
                <Pick
                  label="Organization"
                  value={mine.find((o) => o.id === selected)?.name ?? ""}
                  options={mine.map((o) => o.name)}
                  onChange={(label) => setSelected(mine.find((o) => o.name === label)?.id ?? "")}
                />
                <Field label="Department name" value={department} onChangeText={setDepartment} maxLength={100} />
                <Button
                  label="Group current workspace"
                  busy={busy}
                  disabled={!selected || !department.trim()}
                  onPress={() =>
                    action(
                      () => api(`/workspaces/${wid}/department`, { body: { organization_id: selected, name: department.trim() } }),
                      "Current workspace grouped as a department. Access is unchanged.",
                    )
                  }
                />
              </Disclosure>
            </>
          ) : null}
          {mine.length ? <Consolidations organizations={mine} /> : null}
        </>
      )}
    </Screen>
  );
}

function Consolidations({ organizations }: { organizations: Organization[] }) {
  const [organization, setOrganization] = useState(organizations[0].id);
  const [saved, setSaved] = useState<{ id: string; name: string; current: boolean }[] | null>(null);
  const [open, setOpen] = useState<Worksheet | null>(null);
  const [building, setBuilding] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const root = `/organizations/${organization}/consolidations`;

  useEffect(() => {
    setSaved(null);
    setOpen(null);
    setBuilding(null);
    api<{ id: string; name: string; current: boolean }[]>(root)
      .then(setSaved)
      .catch((cause) => {
        setSaved([]);
        setError(why(cause, "Could not load saved worksheets."));
      });
  }, [root]);

  async function work(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (cause) {
      setError(why(cause, "Please try again."));
    } finally {
      setBusy(false);
    }
  }

  const result = open?.run.result;
  const exportAs = (format: "pdf" | "xlsx" | "csv") =>
    open &&
    work(() =>
      downloadAndShare(`${root}/${open.run.id}/export.${format}?chart=0`, `${open.run.name}.${format === "csv" ? "zip" : format}`, format === "csv" ? MIME.zip : MIME[format]),
    );

  return (
    <>
      <Kicker>Private company worksheet</Kicker>
      <H>Consolidation worksheets</H>
      <P muted>Choose prepared ledgers, map their accounts, then declare your rates and internal adjustments. Your original files stay unchanged.</P>
      {organizations.length > 1 ? (
        <Pick
          label="Worksheet organization"
          value={organizations.find((o) => o.id === organization)?.name ?? ""}
          options={organizations.map((o) => o.name)}
          onChange={(label) => setOrganization(organizations.find((o) => o.name === label)?.id ?? organization)}
        />
      ) : null}
      {building !== null ? (
        <View style={{ display: building ? "flex" : "none" }}>
        <ConsolidationWizard
          key={organization}
          organization={organization}
          onSaved={(record) => {
            setBuilding(null);
            setOpen(record as Worksheet);
            api<{ id: string; name: string; current: boolean }[]>(root)
              .then(setSaved)
              .catch(() => setError("Your worksheet was saved, but the saved list did not reload. The result below is safe."));
          }}
        />
        </View>
      ) : null}
      <Button kind={building ? "ghost" : "secondary"} label={building ? "Hide the draft worksheet" : building === false ? "Continue the draft worksheet" : "Build a new worksheet"} onPress={() => setBuilding(!building)} />
      <Notice tone="error" text={error} />
      {!saved ? (
        <Loading label="Loading saved worksheets…" />
      ) : !saved.length ? (
        <P muted>No saved worksheets yet.</P>
      ) : (
        saved.map((w) => (
          <ListItem
            key={w.id}
            title={w.name}
            meta={w.current ? "Current" : "Historical"}
            onPress={() => work(async () => setOpen(await api<Worksheet>(`${root}/${w.id}`)))}
          />
        ))
      )}
      {open && result ? (
        <Receipt
          title={open.run.name}
          kicker={`${result.period_start} to ${result.period_end} · ${result.reporting_currency} · ${result.sign_convention.replace(/_/g, " ")}`}
          stamp="Double-checked"
        >
          {!open.current ? <Notice text="This is a historical worksheet. A company has a newer source or meaning; the saved result stays unchanged." /> : null}
          <P muted>{result.limitation}</P>
          {result.warnings.map((w) => (
            <Notice
              key={w}
              text={
                w === "reporting_balance_not_zero"
                  ? `The final signed balance is ${result.totals.consolidated} ${result.reporting_currency}. No balancing entry was added.`
                  : "Some declared internal company balances remain. Review each company's contribution below."
              }
            />
          ))}
          <Table columns={["Group account", result.reporting_currency]} rows={result.consolidated.map((b) => [b.group_account, b.amount])} />
          {Object.entries(result.totals).map(([key, value]) => (
            <Line key={key} label={`Total ${key.replace(/_/g, " ")}`} value={`${value} ${result.reporting_currency}`} />
          ))}
          <Disclosure title="Combined balances and adjustments">
            <Table columns={["Combined", result.reporting_currency]} rows={result.combined.map((b) => [b.group_account, b.amount])} />
            <Table columns={["Elimination", result.reporting_currency]} rows={result.elimination_totals.map((b) => [b.group_account, b.amount])} />
          </Disclosure>
          <Disclosure title="Each company's contribution">
            {result.contributions.map((c) => (
              <View key={c.company_id} style={{ gap: space(1) }}>
                <Line label={`${c.name} original (${c.currency})`} value={c.source_total} strong />
                <Line label={`Translated (${result.reporting_currency})`} value={c.translated_total} />
                <Table columns={["Group account", result.reporting_currency]} rows={c.accounts.map((b) => [b.group_account, b.amount])} />
              </View>
            ))}
          </Disclosure>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space(2) }}>
            <Button kind="ghost" label="PDF" onPress={() => exportAs("pdf")} disabled={busy} />
            <Button kind="ghost" label="Excel" onPress={() => exportAs("xlsx")} disabled={busy} />
            <Button kind="ghost" label="CSV bundle" onPress={() => exportAs("csv")} disabled={busy} />
          </View>
        </Receipt>
      ) : null}
    </>
  );
}
