/* Use case: Finds data in the workspace by its saved business meaning on the phone (the website's Search data view).
What it does: Searches the live catalog for descriptions, column meanings, metric names and document titles, shows each source's meaning state and dates, and opens a match as the current file. */

import { useState } from "react";
import { View } from "react-native";
import { api, listFiles } from "../api";
import { useNav } from "../nav";
import { space } from "../theme";
import { Button, Empty, Field, Line, Notice, P, Receipt, Screen, when, why } from "../ui";

type Entry = {
  dataset_id: string;
  name: string;
  description: string;
  state: string;
  source_uploaded_at: string | null;
  source_revised_at: string | null;
  definition_version: number;
  documents: { id: string; name: string }[];
};

export function SearchScreen() {
  const nav = useNav();
  const [query, setQuery] = useState("");
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function search() {
    setBusy(true);
    setError("");
    setEntries(null);
    try {
      setEntries(await api<Entry[]>(`/workspaces/${nav.workspaceId}/catalog?q=${encodeURIComponent(query.trim())}`));
    } catch (cause) {
      setError(why(cause, "Search is unavailable right now."));
    } finally {
      setBusy(false);
    }
  }

  async function open(entry: Entry) {
    setBusy(true);
    setError("");
    try {
      const source = (await listFiles(nav.workspaceId)).find((f) => f.datasetId === entry.dataset_id);
      if (!source) throw new Error("This data has no uploaded file yet.");
      nav.open({ mode: "analytics", tab: "insights", source });
    } catch (cause) {
      setError(why(cause, "This source is unavailable."));
      setBusy(false);
    }
  }

  return (
    <Screen kicker="Find data by meaning" title="Search data" onBack={nav.back}>
      <P muted>Search saved descriptions, column meanings, metric names or document titles. Dates describe the saved snapshots.</P>
      <Field
        label="Search your catalog"
        value={query}
        onChangeText={setQuery}
        maxLength={200}
        placeholder="For example: paid revenue"
        returnKeyType="search"
        onSubmitEditing={search}
      />
      <Button label={busy ? "Searching…" : "Find data"} onPress={search} busy={busy} />
      <Notice text={error} tone="error" />
      {entries?.length === 0 ? <Empty title="No matching data found." text="Try a different word, or a column or measure name." /> : null}
      {entries?.map((entry) => (
        <Receipt key={entry.dataset_id} title={entry.name} stamp={entry.state.replace(/_/g, " ")} stampTone={entry.state === "confirmed" ? "field" : "saffron"}>
          <P>{entry.description || "No saved description yet."}</P>
          <View style={{ marginTop: space(2) }}>
            <Line label="Meaning version" value={entry.definition_version} />
            <Line label="Uploaded" value={entry.source_uploaded_at ? when(entry.source_uploaded_at) : "No upload"} />
            <Line label="Revised" value={entry.source_revised_at ? when(entry.source_revised_at) : "Not profiled"} />
            {entry.documents.length ? <Line label="Documents" value={entry.documents.map((d) => d.name).join(", ")} /> : null}
          </View>
          <Button kind="secondary" label={`Open ${entry.name}`} onPress={() => open(entry)} disabled={busy} style={{ marginTop: space(3) }} />
        </Receipt>
      ))}
    </Screen>
  );
}
