/* Use case: Builds a new private company consolidation worksheet on the phone, the same three steps as the website.
What it does: Picks two to eight company ledgers, reads their fields and accounts through the server, collects account mappings, declared exchange rates, counterparties and internal adjustments, then saves the worksheet only after an explicit confirmation. */

import { useEffect, useState } from "react";
import { View } from "react-native";
import { api } from "../api";
import { space } from "../theme";
import { Button, Card, Choice, Field, H, Kicker, Line, Loading, Notice, P, Pick, Receipt, Toggle, why } from "../ui";

type CompanyOption = { workspace_id: string; name: string; datasets: { id: string; name: string; uploads: { id: string; filename: string }[] }[] };
type SourceOptions = {
  workspace_id: string;
  dataset_id: string;
  upload_id: string;
  revision_id: string;
  understanding_id: string;
  name: string;
  row_count: number;
  accounts: string[];
  counterparties: string[];
  amounts: { name: string; currency: string }[];
};
type Mapping = { account: string; group_account: string; rate_key: string };
type Rate = { key: string; basis: "closing" | "transaction_average" | "historical"; value: string; as_of: string; reference: string };
type Entry = { company_id: string; account: string; counterparty: string; amount: string };
type Journal = { name: string; entries: Entry[] };
type Company = {
  workspace_id: string;
  file: string;
  options?: SourceOptions;
  account_column: string;
  amount_column: string;
  counterparty_column: string;
  currency: string;
  preview?: { accounts: string[]; counterparties: string[]; row_count: number };
  mappings: Mapping[];
  rates: Rate[];
  parties: Record<string, string>;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const EXTERNAL = "External / leave unmapped";
const BASES = [
  ["closing", "Closing"],
  ["transaction_average", "Average"],
  ["historical", "Historical"],
] as const;
const empty = (): Company => ({ workspace_id: "", file: "", account_column: "", amount_column: "", counterparty_column: "", currency: "", mappings: [], rates: [], parties: {} });

export function ConsolidationWizard({ organization, onSaved }: { organization: string; onSaved: (record: unknown) => void }) {
  const root = `/organizations/${organization}/consolidations`;
  const [available, setAvailable] = useState<CompanyOption[] | null>(null);
  const [companies, setCompanies] = useState<Company[]>([empty(), empty()]);
  const [name, setName] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [currency, setCurrency] = useState("");
  const [sign, setSign] = useState<"debit_positive" | "credit_positive">("debit_positive");
  const [journals, setJournals] = useState<Journal[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ companies: CompanyOption[] }>(`${root}/options`)
      .then((value) => setAvailable(value.companies))
      .catch((cause) => {
        setAvailable([]);
        setError(why(cause, "Could not load your company workspaces."));
      });
  }, [root]);

  async function work(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (cause) {
      setError(why(cause, "Please try again. Your draft is kept."));
    } finally {
      setBusy(false);
    }
  }

  function edit(index: number, change: Partial<Company>) {
    setCompanies((old) => old.map((item, at) => (at === index ? { ...item, ...change } : item)));
    setConfirmed(false);
  }
  const title = (c: Company) => available?.find((item) => item.workspace_id === c.workspace_id)?.name ?? "Company";
  const nameOf = (id: string) => available?.find((item) => item.workspace_id === id)?.name ?? "";
  const fields = (c: Company) => ({
    workspace_id: c.workspace_id,
    dataset_id: c.options!.dataset_id,
    upload_id: c.options!.upload_id,
    revision_id: c.options!.revision_id,
    understanding_id: c.options!.understanding_id,
    account_column: c.account_column,
    amount_column: c.amount_column,
    counterparty_column: c.counterparty_column || null,
    currency: c.currency,
  });

  function readFields(index: number) {
    const c = companies[index];
    const [dataset_id, upload_id] = c.file.split(":");
    return work(async () => {
      const options = await api<SourceOptions>(`${root}/source-options`, { body: { workspace_id: c.workspace_id, dataset_id, upload_id } });
      edit(index, { options, preview: undefined, account_column: "", amount_column: "", counterparty_column: "", currency: "", mappings: [], rates: [], parties: {} });
    });
  }

  function readAccounts(index: number) {
    const c = companies[index];
    return work(async () => {
      const preview = await api<NonNullable<Company["preview"]>>(`${root}/preview-company`, { body: fields(c) });
      edit(index, {
        preview,
        mappings: preview.accounts.map((account) => ({ account, group_account: account, rate_key: "rate-1" })),
        rates: [{ key: "rate-1", basis: "closing", value: c.currency === currency ? "1" : "", as_of: end, reference: "" }],
        parties: {},
      });
    });
  }

  function editRate(index: number, position: number, change: Partial<Rate>) {
    const c = companies[index];
    const previous = c.rates[position].key;
    edit(index, {
      rates: c.rates.map((item, at) => (at === position ? { ...item, ...change } : item)),
      mappings: c.mappings.map((item) => (change.key !== undefined && item.rate_key === previous ? { ...item, rate_key: change.key } : item)),
    });
  }

  function removeRate(index: number, position: number) {
    const c = companies[index];
    const previous = c.rates[position].key;
    edit(index, {
      rates: c.rates.filter((_, at) => at !== position),
      mappings: c.mappings.map((item) => (item.rate_key === previous ? { ...item, rate_key: "" } : item)),
    });
  }

  function addRate(index: number) {
    const c = companies[index];
    let n = 1;
    while (c.rates.some((rate) => rate.key === `rate-${n}`)) n += 1;
    edit(index, { rates: [...c.rates, { key: `rate-${n}`, basis: "historical", value: "", as_of: end, reference: "" }] });
  }

  function editJournal(index: number, change: Partial<Journal>) {
    setJournals((old) => old.map((item, at) => (at === index ? { ...item, ...change } : item)));
    setConfirmed(false);
  }
  function editEntry(index: number, position: number, change: Partial<Entry>) {
    const journal = journals[index];
    editJournal(index, { entries: journal.entries.map((item, at) => (at === position ? { ...item, ...change } : item)) });
  }

  function save() {
    return work(async () => {
      const body = {
        name: name.trim(),
        companies: companies.map((c) => ({
          ...fields(c),
          period_start: start,
          period_end: end,
          sign_convention: sign,
          coverage_confirmed: true,
          counterparties: Object.entries(c.parties)
            .filter(([, id]) => id)
            .map(([raw_value, company_id]) => ({ raw_value, company_id })),
        })),
        worksheet: {
          reporting_currency: currency,
          assumptions_confirmed: true,
          mappings: Object.fromEntries(companies.map((c) => [c.workspace_id, c.mappings])),
          rates: Object.fromEntries(companies.map((c) => [c.workspace_id, c.rates])),
          eliminations: journals,
        },
      };
      const record = await api(root, { body });
      setConfirmed(false);
      onSaved(record);
    });
  }

  if (!available) return <Loading label="Loading your company workspaces…" />;

  const sources = companies.every((c) => c.preview) && new Set(companies.map((c) => c.workspace_id)).size === companies.length;
  const basics = !!name.trim() && DAY.test(start) && DAY.test(end) && /^[A-Z]{3}$/.test(currency);
  const mapped = companies.every(
    (c) =>
      c.rates.length > 0 &&
      c.rates.every((r) => r.key.trim() && r.value.trim() && DAY.test(r.as_of) && r.reference.trim()) &&
      c.mappings.every((m) => m.group_account.trim() && c.rates.some((r) => r.key === m.rate_key)),
  );
  const adjusted = journals.every((j) => j.name.trim() && j.entries.every((e) => e.account && e.counterparty && e.amount.trim()));
  const ready = [basics && sources, mapped, adjusted][step];

  return (
    <View style={{ gap: space(3) }}>
      <Kicker>{`Step ${step + 1} of 3 · ${["Choose company files", "Map accounts & rates", "Review adjustments"][step]}`}</Kicker>
      {!available.length ? <P muted>Use an organization you own with at least two company workspaces. You also need full source access to each company.</P> : null}
      <Notice tone="error" text={error} />

      {step === 0 ? (
        <>
          <Field label="Worksheet name" value={name} onChangeText={setName} maxLength={100} />
          <Field label="Reporting currency" value={currency} onChangeText={(v) => { setCurrency(v.toUpperCase()); setConfirmed(false); }} placeholder="USD" maxLength={3} autoCapitalize="characters" />
          <Field label="Period start (YYYY-MM-DD)" value={start} onChangeText={(v) => { setStart(v); setConfirmed(false); }} maxLength={10} keyboardType="numbers-and-punctuation" />
          <Field label="Period end (YYYY-MM-DD)" value={end} onChangeText={(v) => { setEnd(v); setConfirmed(false); }} maxLength={10} keyboardType="numbers-and-punctuation" />
          <Choice
            label="How are amounts signed?"
            options={[["debit_positive", "Debits +"], ["credit_positive", "Credits +"]] as const}
            value={sign}
            onChange={setSign}
          />
          <P muted>Use complete prepared ledgers for the same period. Dates label your declared period; they do not filter rows or turn a transaction list into account balances.</P>
          {companies.map((c, index) => {
            const option = available.find((item) => item.workspace_id === c.workspace_id);
            const choices = available.filter((item) => item.workspace_id === c.workspace_id || !companies.some((other) => other.workspace_id === item.workspace_id));
            const files = (option?.datasets ?? []).flatMap((d) => d.uploads.map((u) => ({ value: `${d.id}:${u.id}`, label: `${d.name} · ${u.filename}` })));
            return (
              <Card key={index}>
                <H>Company {index + 1}</H>
                <Pick
                  label="Company workspace"
                  options={choices.map((item) => item.name)}
                  value={option?.name ?? ""}
                  onChange={(label) => edit(index, { ...empty(), workspace_id: choices.find((item) => item.name === label)?.workspace_id ?? "" })}
                />
                {c.workspace_id ? (
                  <Pick
                    label="Prepared ledger file"
                    options={files.map((f) => f.label)}
                    value={files.find((f) => f.value === c.file)?.label ?? ""}
                    onChange={(label) => edit(index, { file: files.find((f) => f.label === label)?.value ?? "", options: undefined, preview: undefined, mappings: [], rates: [], parties: {} })}
                  />
                ) : null}
                <Button kind="secondary" label="Review ledger fields" disabled={!c.file} busy={busy} onPress={() => readFields(index)} />
                {companies.length > 2 ? (
                  <Button kind="ghost" label={`Remove company ${index + 1}`} onPress={() => { setCompanies((old) => old.filter((_, at) => at !== index)); setJournals([]); setConfirmed(false); }} />
                ) : null}
                {c.options ? (
                  <>
                    <P muted>{c.options.row_count} source rows · confirmed definitions</P>
                    <Pick label="Account field" options={c.options.accounts} value={c.account_column} onChange={(v) => edit(index, { account_column: v, preview: undefined })} />
                    <Pick
                      label="Signed amount field"
                      options={c.options.amounts.map((a) => `${a.name} · ${a.currency}`)}
                      value={c.amount_column ? `${c.amount_column} · ${c.currency}` : ""}
                      onChange={(label) => {
                        const amount = c.options!.amounts.find((a) => `${a.name} · ${a.currency}` === label);
                        edit(index, { amount_column: amount?.name ?? "", currency: amount?.currency ?? "", preview: undefined });
                      }}
                    />
                    <Pick
                      label="Counterparty field (optional)"
                      options={["No counterparty field", ...c.options.counterparties.filter((v) => v !== c.account_column)]}
                      value={c.counterparty_column || "No counterparty field"}
                      onChange={(v) => edit(index, { counterparty_column: v === "No counterparty field" ? "" : v, preview: undefined })}
                    />
                    <Button
                      kind="secondary"
                      label="Read account list"
                      busy={busy}
                      disabled={!c.account_column || !c.amount_column || !DAY.test(end) || !currency}
                      onPress={() => readAccounts(index)}
                    />
                    {c.preview ? <Notice tone="success" text={`All ${c.preview.row_count} ledger rows checked · ${c.preview.accounts.length} accounts ready to map.`} /> : null}
                  </>
                ) : null}
              </Card>
            );
          })}
          <Button kind="ghost" label="Add company" disabled={companies.length >= 8} onPress={() => setCompanies((old) => [...old, empty()])} />
        </>
      ) : null}

      {step === 1 ? (
        <>
          <P muted>Suggested group names repeat the source account. Review every mapping. Rates are reporting-currency units for one company-currency unit; no rates are fetched.</P>
          {companies.map((c, index) => (
            <Card key={c.workspace_id}>
              <H>{`${title(c)} · ${c.currency} → ${currency}`}</H>
              <Kicker>Declared exchange rates</Kicker>
              {c.rates.map((rate, position) => (
                <View key={position} style={{ gap: space(2) }}>
                  <Field label="Rate name" value={rate.key} maxLength={80} onChangeText={(v) => editRate(index, position, { key: v })} />
                  <Choice label="Rate basis" options={BASES} value={rate.basis} onChange={(v) => editRate(index, position, { basis: v })} />
                  <Field label="Exact exchange rate" value={rate.value} keyboardType="decimal-pad" maxLength={100} onChangeText={(v) => editRate(index, position, { value: v })} />
                  <Field label="Rate date (YYYY-MM-DD)" value={rate.as_of} maxLength={10} keyboardType="numbers-and-punctuation" onChangeText={(v) => editRate(index, position, { as_of: v })} />
                  <Field label="Rate reference" value={rate.reference} maxLength={500} placeholder="Where this declared rate came from" onChangeText={(v) => editRate(index, position, { reference: v })} />
                  {c.rates.length > 1 ? <Button kind="ghost" label={`Remove rate ${position + 1}`} onPress={() => removeRate(index, position)} /> : null}
                </View>
              ))}
              <Button kind="ghost" label={`Add rate for ${title(c)}`} disabled={c.rates.length >= 256} onPress={() => addRate(index)} />
              <Kicker>Account mappings</Kicker>
              {c.mappings.map((mapping, position) => (
                <View key={mapping.account} style={{ gap: space(2) }}>
                  <Line label="Source account" value={mapping.account} strong />
                  <Field
                    label="Group account"
                    value={mapping.group_account}
                    maxLength={200}
                    onChangeText={(v) => edit(index, { mappings: c.mappings.map((item, at) => (at === position ? { ...item, group_account: v } : item)) })}
                  />
                  <Pick
                    label="Use declared rate"
                    options={c.rates.map((r) => r.key).filter(Boolean)}
                    value={mapping.rate_key}
                    onChange={(v) => edit(index, { mappings: c.mappings.map((item, at) => (at === position ? { ...item, rate_key: v } : item)) })}
                  />
                </View>
              ))}
              {c.preview!.counterparties.length > 0 ? (
                <>
                  <Kicker>Which names are companies in this worksheet?</Kicker>
                  <P muted>Unmapped names stay external. Only explicit selections can be eliminated.</P>
                  {c.preview!.counterparties.map((raw) => {
                    const others = companies.filter((other) => other.workspace_id !== c.workspace_id);
                    return (
                      <Pick
                        key={raw}
                        label={`Counterparty: ${raw}`}
                        options={[EXTERNAL, ...others.map(title)]}
                        value={c.parties[raw] ? nameOf(c.parties[raw]) : EXTERNAL}
                        onChange={(label) => edit(index, { parties: { ...c.parties, [raw]: others.find((o) => title(o) === label)?.workspace_id ?? "" } })}
                      />
                    );
                  })}
                </>
              ) : null}
            </Card>
          ))}
        </>
      ) : null}

      {step === 2 ? (
        <>
          <P muted>Adjustments are optional. Each journal must balance exactly and refer to matching balances in both companies. Existing balances cannot be over-removed.</P>
          {journals.map((journal, index) => (
            <Card key={index}>
              <Field label="Journal name" value={journal.name} maxLength={200} onChangeText={(v) => editJournal(index, { name: v })} />
              {journal.entries.map((entry, position) => {
                const company = companies.find((c) => c.workspace_id === entry.company_id);
                const others = companies.filter((c) => c.workspace_id !== entry.company_id);
                return (
                  <View key={position} style={{ gap: space(2) }}>
                    <Kicker>{`Journal entry ${position + 1}`}</Kicker>
                    <Pick
                      label="Entry company"
                      options={companies.map(title)}
                      value={company ? title(company) : ""}
                      onChange={(label) => editEntry(index, position, { company_id: companies.find((c) => title(c) === label)?.workspace_id ?? "", account: "", counterparty: "" })}
                    />
                    <Pick label="Source account" options={company?.preview?.accounts ?? []} value={entry.account} onChange={(v) => editEntry(index, position, { account: v })} />
                    <Pick
                      label="Other company"
                      options={others.map(title)}
                      value={entry.counterparty ? nameOf(entry.counterparty) : ""}
                      onChange={(label) => editEntry(index, position, { counterparty: others.find((o) => title(o) === label)?.workspace_id ?? "" })}
                    />
                    <Field label={`Signed adjustment (${currency})`} value={entry.amount} keyboardType="numbers-and-punctuation" maxLength={100} onChangeText={(v) => editEntry(index, position, { amount: v })} />
                    {journal.entries.length > 2 ? (
                      <Button kind="ghost" label={`Remove entry ${position + 1}`} onPress={() => editJournal(index, { entries: journal.entries.filter((_, at) => at !== position) })} />
                    ) : null}
                  </View>
                );
              })}
              <Button
                kind="ghost"
                label="Add journal entry"
                disabled={journal.entries.length >= 64}
                onPress={() => editJournal(index, { entries: [...journal.entries, { company_id: companies[0].workspace_id, account: "", counterparty: "", amount: "" }] })}
              />
              <Button kind="ghost" label="Remove journal" onPress={() => { setJournals((old) => old.filter((_, at) => at !== index)); setConfirmed(false); }} />
            </Card>
          ))}
          <Button
            kind="secondary"
            label="Add internal adjustment"
            disabled={journals.length >= 100}
            onPress={() => {
              setJournals((old) => [...old, { name: "", entries: companies.slice(0, 2).map((c) => ({ company_id: c.workspace_id, account: "", counterparty: "", amount: "" })) }]);
              setConfirmed(false);
            }}
          />
          <Receipt title="Before you save" kicker={`${companies.length} companies · ${start} to ${end} · ${currency}`}>
            <P muted>Same-currency rates must equal 1. A signed imbalance remains visible; Osalytix never adds a balancing entry.</P>
            <P muted>This worksheet uses your accounting decisions. It does not infer ownership, acquisitions, tax or statutory accounting compliance.</P>
            <Toggle
              label="I reviewed the mappings and rates. Each file is a complete prepared ledger for this period and sign convention. The listed internal adjustments are my explicit instructions."
              value={confirmed}
              onChange={setConfirmed}
            />
          </Receipt>
        </>
      ) : null}

      <View style={{ flexDirection: "row", gap: space(2) }}>
        {step > 0 ? <Button kind="secondary" label="Back" disabled={busy} style={{ flex: 1 }} onPress={() => { setStep((s) => s - 1); setConfirmed(false); }} /> : null}
        {step < 2 ? (
          <Button label={step === 0 ? "Continue to mappings" : "Continue to review"} disabled={busy || !ready} style={{ flex: 2 }} onPress={() => setStep((s) => s + 1)} />
        ) : (
          <Button label="Calculate & save worksheet" busy={busy} disabled={!confirmed || !ready} style={{ flex: 2 }} onPress={save} />
        )}
      </View>
      {!ready && !busy ? (
        <P muted>
          {step === 0
            ? "Fill in the name, a three-letter currency, both dates as YYYY-MM-DD, and read the account list for every company."
            : step === 1
              ? "Every rate needs a name, value, date and reference, and every account needs a group name and a declared rate."
              : "Every journal needs a name, and each entry an account, the other company and an amount."}
        </P>
      ) : null}
    </View>
  );
}
