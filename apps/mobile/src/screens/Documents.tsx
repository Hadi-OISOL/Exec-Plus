/* Use case: The phone version of the website's "Documents" view: reference documents next to a data file.
What it does: Lists the file's private and shared documents, uploads a picked TXT or Markdown file (up to 1 MiB) as raw text, searches them and shows matching passages with their checked source citation. */

import * as DocumentPicker from "expo-document-picker";
import { useState } from "react";
import { Text, View } from "react-native";
import { api, Source } from "../api";
import { useNav } from "../nav";
import { color, font, space } from "../theme";
import { Button, Empty, ErrorText, Field, H, ListItem, Loading, Notice, P, Receipt, Screen, Toggle, s, useLoad, why } from "../ui";

type Document = { id: string; name: string; shared: boolean };
type Passage = { chunk_id: string; name: string; text: string; citation_url: string };

const LIMIT = 1024 * 1024;

export function DocumentsScreen({ source }: { source: Source }) {
  const nav = useNav();
  const dataset = `/workspaces/${source.workspaceId}/datasets/${source.datasetId}`;
  const { data: documents, error, reload } = useLoad(() => api<Document[]>(`${dataset}/documents`), [dataset]);
  const [shared, setShared] = useState(false);
  const [query, setQuery] = useState("");
  const [passages, setPassages] = useState<Passage[] | null>(null);
  const [citations, setCitations] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [failure, setFailure] = useState("");
  const [notice, setNotice] = useState("");

  async function upload() {
    setFailure("");
    setNotice("");
    const picked = await DocumentPicker.getDocumentAsync({ type: ["text/plain", "text/markdown", "text/*"], copyToCacheDirectory: true });
    if (picked.canceled || !picked.assets?.length) return;
    const asset = picked.assets[0];
    if (asset.size && asset.size > LIMIT) return setFailure("Documents must be at most 1 MiB.");
    setBusy("upload");
    try {
      const blob = await (await fetch(asset.uri)).blob();
      await api(`${dataset}/documents?name=${encodeURIComponent(asset.name.slice(0, 100))}&shared=${shared}`, {
        method: "POST",
        raw: blob,
        contentType: "text/plain",
      });
      setNotice(`${asset.name} added${shared ? " for your workspace" : " privately"}.`);
      reload();
    } catch (cause) {
      setFailure(why(cause, "The document could not be uploaded."));
    } finally {
      setBusy("");
    }
  }

  async function search() {
    const q = query.trim();
    if (!q) return;
    setBusy("search");
    setFailure("");
    setCitations({});
    try {
      const result = await api<{ passages: Passage[] }>(`${dataset}/knowledge/search`, { body: { query: q.slice(0, 500) } });
      setPassages(result.passages);
    } catch (cause) {
      setFailure(why(cause, "Search failed."));
    } finally {
      setBusy("");
    }
  }

  async function cite(passage: Passage) {
    setFailure("");
    try {
      const result = await api<{ text: string }>(passage.citation_url);
      setCitations((all) => ({ ...all, [passage.chunk_id]: result.text }));
    } catch (cause) {
      setFailure(why(cause, "The citation could not be opened."));
    }
  }

  return (
    <Screen kicker={`Documents · ${source.datasetName}`} title="Reference documents" onBack={nav.back}>
      <P muted>Add TXT or Markdown notes up to 1 MiB. Search returns the exact source passages with citations.</P>
      <ErrorText text={error} />
      <ErrorText text={failure} />
      <Notice text={notice} tone="success" />
      <Toggle label="Share with my workspace (otherwise only you can see it)" value={shared} onChange={setShared} />
      <Button label="Add a document" onPress={upload} busy={busy === "upload"} disabled={!!busy} />

      <H>Search</H>
      <Field label="Search documents" value={query} onChangeText={setQuery} maxLength={500} returnKeyType="search" onSubmitEditing={search} />
      <Button kind="secondary" label="Search knowledge" onPress={search} busy={busy === "search"} disabled={!!busy || !query.trim()} />
      {passages && !passages.length ? <P muted>No matching passages you are allowed to see.</P> : null}
      {passages?.map((p) => (
        <Receipt key={p.chunk_id} title={p.name} kicker="Source passage">
          <Text style={[s.p, { fontFamily: font.serif }]} selectable>
            {p.text}
          </Text>
          {citations[p.chunk_id] !== undefined ? (
            <View style={{ marginTop: space(3), borderLeftWidth: 3, borderLeftColor: color.primaryText, paddingLeft: space(3) }}>
              <Text style={s.meta}>CHECKED SOURCE PASSAGE</Text>
              <Text style={s.p} selectable>
                {citations[p.chunk_id]}
              </Text>
            </View>
          ) : (
            <Button kind="ghost" label="Open citation" onPress={() => cite(p)} style={{ alignSelf: "flex-start", marginTop: space(2) }} />
          )}
        </Receipt>
      ))}

      <H>Documents</H>
      {!documents ? (
        error ? null : <Loading label="Loading documents…" />
      ) : !documents.length ? (
        <Empty title="No documents yet" text="Add a policy, a glossary or notes so answers can quote them." />
      ) : (
        documents.map((d) => <ListItem key={d.id} title={d.name} meta={d.shared ? "WORKSPACE" : "PRIVATE"} />)
      )}
    </Screen>
  );
}
