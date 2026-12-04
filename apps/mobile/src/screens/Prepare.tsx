/* Use case: The phone version of the website's "Prepare data" view for one upload.
What it does: Shows the active revision's file checks and column profile, previews then applies cleaning and renaming after an explicit review, restores earlier revisions and imports another sheet of a workbook as its own file. */

import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { api, rootOf, Source, Upload } from "../api";
import { useNav } from "../nav";
import { color, font, space } from "../theme";
import {
  Button,
  Card,
  Disclosure,
  Empty,
  ErrorText,
  Figure,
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
  Toggle,
  s,
  useLoad,
  when,
  why,
} from "../ui";

type Column = {
  name: string;
  type: string;
  role: string;
  semantic_tags: string[];
  missing: number;
  type_conflicts: number;
  invalid_dates: number;
  distinct_count: number;
  date_min: string | null;
  date_max: string | null;
};
type Profile = {
  row_count: number;
  column_count: number;
  quality_score: string;
  columns: Column[];
  quality_checks: { code: string; count: number; explanation: string }[];
};
type Revision = {
  id: string;
  parent_id: string | null;
  profile: Profile;
  created_at: string;
  source_checksum: string;
  output_checksum: string;
  recipe: object[];
  algorithm: string;
};
type Step = { trim: boolean; drop_duplicates: boolean; drop_missing: boolean; mapping: Record<string, string> };
type Preview = {
  revision: Revision;
  headers: string[];
  rows: string[][];
  removed_rows: number;
  sample?: { label: string; rows: number; source_rows: number; apply_limit_rows: number };
};
type SheetListing = { sheets: { name: string; rows: number | null }[]; imported: string | null };

const EMPTY: Step = { trim: false, drop_duplicates: false, drop_missing: false, mapping: {} };
const CHECKS: Record<string, string> = {
  missing_values: "Missing values",
  duplicate_rows: "Repeated rows",
  type_conflicts: "Mixed data types",
  invalid_dates: "Invalid dates",
  unsupported_structures: "Unsupported structure",
};
const checkName = (code: string) => CHECKS[code] ?? code.replace(/_/g, " ");

function RawTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: space(2) }}>
      <View>
        <View style={[s.tr, { borderBottomColor: color.text, borderBottomWidth: 1.5 }]}>
          {headers.map((h, j) => (
            <Text key={`${h}-${j}`} style={[s.td, s.th]} numberOfLines={2}>
              {h}
            </Text>
          ))}
        </View>
        {rows.map((row, i) => (
          <View key={i} style={[s.tr, i % 2 === 1 && { backgroundColor: color.surfaceSunken }]}>
            {row.map((cell, j) => (
              <Text key={j} style={[s.td, !cell && { color: color.textMuted }]} numberOfLines={2} selectable>
                {cell || "(missing)"}
              </Text>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function Sheets({ source }: { source: Source }) {
  const nav = useNav();
  const [listing, setListing] = useState<SheetListing | null>(null);
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    api<SheetListing>(`${rootOf(source)}/sheets`)
      .then(setListing)
      .catch(() => undefined);
  }, [source.upload.id]);
  const others = (listing?.sheets ?? []).filter((x) => x.rows !== 0 && x.name !== listing?.imported).map((x) => x.name);
  if (!listing || !others.length) return null;
  const picked = choice || others[0];

  async function importSheet() {
    setBusy(true);
    setError("");
    try {
      const upload = await api<Upload>(`${rootOf(source)}/sheets/import`, { body: { sheet: picked } });
      const datasets = await api<{ id: string; name: string }[]>(`/workspaces/${source.workspaceId}/datasets`).catch(() => []);
      const datasetName = datasets.find((d) => d.id === upload.dataset_id)?.name ?? picked;
      nav.open({ mode: "analytics", tab: "insights", fresh: true, source: { workspaceId: source.workspaceId, datasetId: upload.dataset_id, datasetName, upload } });
    } catch (cause) {
      setError(why(cause, "The sheet could not be imported."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Receipt title="Other sheets in this file" kicker="Workbook">
      {listing.sheets
        .filter((x) => x.rows !== 0)
        .map((x) => (
          <Line key={x.name} label={x.name === listing.imported || (!listing.imported && x === listing.sheets[0]) ? `${x.name} (imported)` : x.name} value={x.rows === null ? "—" : `${x.rows} rows`} />
        ))}
      <View style={{ marginTop: space(3), gap: space(3) }}>
        <Pick label="Import this sheet as its own file" options={others} value={picked} onChange={setChoice} />
        <ErrorText text={error} />
        <Button label={`Import “${picked}”`} onPress={importSheet} busy={busy} />
      </View>
    </Receipt>
  );
}

export function PrepareScreen({ source }: { source: Source }) {
  const nav = useNav();
  const root = rootOf(source);
  const { data, error, reload } = useLoad(
    async () => {
      const active = await api<Revision>(`${root}/profile`);
      const history = await api<Revision[]>(`${root}/revisions`);
      return { active, history };
    },
    [root],
  );
  const [step, setStep] = useState<Step>(EMPTY);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [notice, setNotice] = useState("");

  const update = (next: Step) => {
    setStep(next);
    setPreview(null);
    setReviewed(false);
  };

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setFailure("");
    setNotice("");
    try {
      await action();
    } catch (cause) {
      setFailure(why(cause, "Request failed. Try again."));
    } finally {
      setBusy(false);
    }
  }

  function done(message: string) {
    setPreview(null);
    setReviewed(false);
    setStep(EMPTY);
    setNotice(message);
    reload();
  }

  const active = data?.active;
  const flagged = active?.profile.quality_checks.filter((c) => c.count > 0) ?? [];

  return (
    <Screen kicker={`Prepare · ${source.datasetName}`} title="Know your file. Clean it safely." onBack={nav.back}>
      <ErrorText text={error} />
      <ErrorText text={failure} />
      <Notice text={notice} tone="success" />
      {!data ? (
        error ? (
          <Button kind="secondary" label="Reload profile" onPress={reload} />
        ) : (
          <Loading label="Reading your active data…" />
        )
      ) : !active ? (
        <Empty title="No profile yet" text="Upload the file again from Files." />
      ) : (
        <>
          <Card tone="field">
            <Text style={{ fontFamily: font.mono, fontSize: 11, letterSpacing: 1.4, color: color.onFieldMuted }}>YOUR ACTIVE DATA</Text>
            <Text style={{ fontFamily: font.serif, fontSize: 24, color: color.onField, marginTop: space(1) }}>
              {active.profile.row_count} rows · {active.profile.column_count} columns
            </Text>
            <Text style={{ color: color.onFieldMuted, lineHeight: 20, marginTop: space(1) }}>
              You are viewing the active version. Your original upload is always kept.
            </Text>
          </Card>

          <Receipt
            title="File checks"
            stamp={flagged.length ? `${flagged.length} to review` : "All clear"}
            stampTone={flagged.length ? "saffron" : "field"}
            footer="Checks file structure, not business accuracy"
          >
            <Figure label="File consistency score" value={active.profile.quality_score} unit="/100" />
            <View style={{ marginTop: space(3) }}>
              {active.profile.quality_checks.map((check) => (
                <Line key={check.code} label={checkName(check.code)} value={check.count} strong={check.count > 0} />
              ))}
            </View>
            {flagged.map((check) => (
              <Text key={check.code} style={[s.muted, { marginTop: space(2) }]}>
                <Text style={{ fontWeight: "700", color: color.text }}>{checkName(check.code)}: </Text>
                {check.explanation}
              </Text>
            ))}
          </Receipt>

          <Sheets source={source} />

          <Button kind="secondary" label="Review what each column means" onPress={() => nav.push({ name: "meaning", source })} />

          <Disclosure title={`Explore columns (${active.profile.column_count})`}>
            <P muted>Types and tags are suggestions from column names and values. Review identifier columns before analysis.</P>
            {active.profile.columns.map((c) => (
              <View key={c.name} style={{ paddingVertical: space(2), borderBottomWidth: 1, borderBottomColor: color.border }}>
                <Text style={{ fontFamily: font.mono, fontWeight: "700", color: color.text }}>{c.name}</Text>
                <Text style={s.muted}>
                  {c.type} · {c.role}
                  {c.semantic_tags.length ? ` · ${c.semantic_tags.join(", ")}` : ""}
                </Text>
                <Text style={s.meta}>
                  MISSING {c.missing} · CONFLICTS {c.type_conflicts} · BAD DATES {c.invalid_dates} · DISTINCT {c.distinct_count}
                </Text>
                {c.date_min ? <Text style={s.meta}>{c.date_min} TO {c.date_max}</Text> : null}
              </View>
            ))}
          </Disclosure>

          <Disclosure title="Clean or rename fields">
            <P muted>Your original stays unchanged. Removing repeated or incomplete rows can remove valid records, so look at the preview first.</P>
            <Toggle label="Trim spaces around values" value={step.trim} onChange={(v) => update({ ...step, trim: v })} />
            <Toggle label="Remove exact duplicate rows" value={step.drop_duplicates} onChange={(v) => update({ ...step, drop_duplicates: v })} />
            <Toggle label="Remove rows with missing values" value={step.drop_missing} onChange={(v) => update({ ...step, drop_missing: v })} />
            <Disclosure title="Rename columns">
              <P muted>Use clear, unique names. Renaming also updates the column's suggested tags.</P>
              {active.profile.columns.map((c) => (
                <Field
                  key={c.name}
                  label={`Rename ${c.name}`}
                  value={step.mapping[c.name] ?? c.name}
                  maxLength={100}
                  autoCapitalize="none"
                  onChangeText={(v) => update({ ...step, mapping: { ...step.mapping, [c.name]: v } })}
                />
              ))}
            </Disclosure>
            <Button
              kind="secondary"
              label="Preview changes"
              busy={busy && !preview}
              disabled={busy}
              onPress={() =>
                run(async () => {
                  setPreview(await api<Preview>(`${root}/cleaning/preview`, { body: { ...step, expected_revision_id: active.id } }));
                  setReviewed(false);
                })
              }
            />
            {preview ? (
              <Receipt title="Changes to review" kicker="Preview" stamp="Not applied" stampTone="saffron">
                <Line label="Rows removed" value={preview.removed_rows} />
                <Line label="Rows remaining" value={preview.revision.profile.row_count} />
                <Line label="Consistency score" value={`${preview.revision.profile.quality_score}/100`} />
                <P muted>
                  {preview.sample
                    ? `${preview.sample.label} The counts and score describe that sample. Applying works for files up to ${preview.sample.apply_limit_rows} rows; this file has ${preview.sample.source_rows}.`
                    : "At most the first 10 output rows are shown. The counts and score cover the whole file."}
                </P>
                <RawTable headers={preview.headers} rows={preview.rows} />
                <View style={{ marginTop: space(3), gap: space(2) }}>
                  <Toggle label="I looked at this preview and want to apply it" value={reviewed} onChange={setReviewed} />
                  <Button
                    label="Apply reviewed changes"
                    disabled={!reviewed || busy}
                    busy={busy}
                    onPress={() =>
                      run(async () => {
                        await api(`${root}/cleaning/apply`, { body: { ...step, expected_revision_id: active.id } });
                        done("Changes applied. The original file is kept; you can restore any revision below.");
                      })
                    }
                  />
                </View>
              </Receipt>
            ) : null}
          </Disclosure>

          <H>Revision history</H>
          <P muted>Restoring changes the active version. It keeps all history and the original file.</P>
          {data.history.map((revision, index) => {
            const label = revision.parent_id ? `Revision ${index + 1}` : "Original";
            const isActive = revision.id === active.id;
            return (
              <ListItem
                key={revision.id}
                title={label}
                hint={`${revision.profile.row_count} rows · ${when(revision.created_at)}`}
                right={
                  isActive ? (
                    <Text style={[s.meta, { color: color.primaryText, fontWeight: "800" }]}>ACTIVE</Text>
                  ) : (
                    <Button
                      kind="ghost"
                      label="Restore"
                      disabled={busy}
                      onPress={() =>
                        run(async () => {
                          await api(`${root}/restore`, { body: { expected_revision_id: active.id, revision_id: revision.id } });
                          done(`${label} restored.`);
                        })
                      }
                    />
                  )
                }
              />
            );
          })}
          <Disclosure title="Lineage details">
            <Text style={s.meta}>ALGORITHM {active.algorithm}</Text>
            <Text style={s.meta} selectable>
              SOURCE SHA-256 {active.source_checksum}
            </Text>
            <Text style={s.meta} selectable>
              OUTPUT SHA-256 {active.output_checksum}
            </Text>
            <Text style={[s.meta, { color: color.text }]} selectable>
              {JSON.stringify(active.recipe, null, 2)}
            </Text>
          </Disclosure>
        </>
      )}
    </Screen>
  );
}
