/* Use case: The phone app's home: the user's data files, uploads and sample files.
What it does: Lists every upload in the current workspace, uploads a picked file in resumable chunks (up to 500 MB) with progress, cancel and resume, imports fictional samples and shows storage use. */

import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { api, listFiles, Source, Upload } from "../api";
import { useNav } from "../nav";
import { color, font, space } from "../theme";
import { Button, Card, ErrorText, H, Loading, P, Screen, s } from "../ui";
import { MAX_UPLOAD_BYTES, formatBytes as size, progressFraction } from "../upload-values";
import { cancelUpload, Pending, pendingUploads, Progress, resumeUpload, uploadFile } from "../uploads";

type Dataset = { id: string; name: string };
type Sample = { id: string; name: string; description: string };

const MIME: Record<string, string> = {
  csv: "text/csv",
  txt: "text/plain",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};


export function FilesScreen() {
  const nav = useNav();
  const wid = nav.workspaceId;
  const [files, setFiles] = useState<Source[] | null>(null);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [storage, setStorage] = useState<{ used_bytes: number; quota_bytes: number } | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [sending, setSending] = useState<{ name: string; received: number; size: number; phase: "uploading" | "processing" } | null>(null);
  const stopper = useRef<AbortController | null>(null);

  useEffect(() => {
    const check = () => pendingUploads(wid).then(setPending).catch(() => undefined);
    check();
    const sub = AppState.addEventListener("change", (state) => state === "active" && check());
    return () => sub.remove();
  }, [wid]);

  const load = useCallback(async () => {
    setError("");
    try {
      setFiles(await listFiles(wid));
      api("/me/storage").then(setStorage).catch(() => undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load files.");
      setFiles([]);
    }
  }, [wid]);

  useEffect(() => {
    load();
    api<Sample[]>("/samples").then(setSamples).catch(() => undefined);
  }, [load]);

  async function track(name: string, work: (progress: Progress, signal: AbortSignal) => Promise<Upload>) {
    setError("");
    const controller = new AbortController();
    stopper.current = controller;
    setSending({ name, received: 0, size: 0, phase: "uploading" });
    try {
      const upload = await work((received, total, phase) => setSending({ name, received, size: total, phase }), controller.signal);
      const list = await listFiles(wid);
      setFiles(list);
      const opened = list.find((f) => f.upload.id === upload.id);
      if (opened) nav.open({ mode: "analytics", tab: "insights", fresh: true, source: opened });
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Upload failed.");
    } finally {
      stopper.current = null;
      setSending(null);
      pendingUploads(wid).then(setPending).catch(() => undefined);
    }
  }

  async function pick() {
    setError("");
    const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
    if (picked.canceled || !picked.assets?.length) return;
    const asset = picked.assets[0];
    const extension = asset.name.split(".").pop()?.toLowerCase() ?? "";
    const bytes = asset.size ?? new File(asset.uri).size ?? 0;
    if (bytes > MAX_UPLOAD_BYTES) return setError("This file is too large. Files can be up to 500 MB.");
    await track(asset.name, async (progress, signal) => {
      const name = asset.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "My data";
      const dataset = await api<Dataset>(`/workspaces/${wid}/datasets`, { body: { name: name.slice(0, 100) } });
      const file = { workspaceId: wid, uri: asset.uri, name: asset.name, size: bytes, contentType: MIME[extension] ?? asset.mimeType ?? "application/octet-stream" };
      return uploadFile(file, progress, signal, dataset.id);
    });
  }

  async function discard(item: Pending) {
    await cancelUpload(item);
    setPending(await pendingUploads(wid));
  }

  async function sample(item: Sample) {
    setBusy("Adding " + item.name);
    setError("");
    try {
      const upload = await api<Upload>(`/workspaces/${wid}/samples/${item.id}`, { method: "POST" });
      await load();
      nav.open({ mode: "analytics", tab: "insights", fresh: true, source: { workspaceId: wid, datasetId: upload.dataset_id, datasetName: item.name, upload } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add the sample.");
    } finally {
      setBusy("");
    }
  }

  return (
    <Screen kicker="Your data" title="Files" onBack={nav.back} scroll={false}>
      <ScrollView
        contentContainerStyle={{ gap: space(4), paddingBottom: space(24) }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        <Card style={{ backgroundColor: color.field, borderColor: color.primaryText }}>
          <Text style={{ color: color.onField, fontFamily: font.serif, fontSize: 20 }}>Bring a file. Ask anything.</Text>
          <Text style={{ color: color.onFieldMuted, marginTop: space(1), marginBottom: space(4), lineHeight: 20 }}>
            CSV, Excel, JSON, Parquet and more, up to 500 MB. Every answer is calculated from your file.
          </Text>
          <Button label={busy || "Upload a file"} onPress={pick} busy={!!busy} disabled={!!sending} />
        </Card>
        {sending ? (
          <Card>
            <Text style={s.listTitle} numberOfLines={1}>
              {sending.phase === "processing" ? `Reading ${sending.name}…` : `Uploading ${sending.name}`}
            </Text>
            <View
              style={{ height: 8, backgroundColor: color.surfaceSunken, borderRadius: 4, overflow: "hidden", marginVertical: space(2) }}
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: sending.size || 1, now: sending.received }}
            >
              <View style={{ height: 8, width: `${progressFraction(sending.received, sending.size) * 100}%`, backgroundColor: color.primary }} />
            </View>
            <Text style={s.meta}>
              {sending.phase === "processing" ? "UPLOADED. OSALYTIX IS READING THE FILE." : `${size(sending.received)} OF ${size(sending.size)} SENT`}
            </Text>
            {sending.phase === "uploading" ? <Button kind="ghost" label="Cancel upload" onPress={() => stopper.current?.abort()} /> : null}
          </Card>
        ) : null}
        {!sending &&
          pending.map((item) => (
            <Card key={item.sessionId}>
              <Text style={s.listTitle} numberOfLines={1}>
                {item.name}
              </Text>
              <P muted>This upload stopped before it finished ({size(item.size)}). Osalytix keeps the parts it already has.</P>
              <Button label="Resume upload" onPress={() => track(item.name, (progress, signal) => resumeUpload(item, progress, signal))} />
              <Button kind="ghost" label="Discard" onPress={() => discard(item)} />
            </Card>
          ))}
        <ErrorText text={error} />
        {storage && (
          <P muted>
            Storage: {size(storage.used_bytes)} of {size(storage.quota_bytes)} used
          </P>
        )}
        {files === null ? (
          <Loading label="Loading your files" />
        ) : files.length === 0 ? (
          <P muted>No files yet. Upload one or start with a sample below.</P>
        ) : (
          files.map((f) => (
            <Pressable key={f.upload.id} onPress={() => nav.open({ mode: "analytics", tab: "insights", source: f })} accessibilityRole="button">
              {({ pressed }) => (
                <Card style={{ opacity: pressed ? 0.85 : 1 }}>
                  <Text style={{ fontFamily: font.serif, fontSize: 18, color: color.text }} numberOfLines={1}>
                    {f.datasetName}
                  </Text>
                  <Text style={[s.muted, { marginTop: 2 }]} numberOfLines={1}>
                    {f.upload.filename}
                  </Text>
                  <View style={[s.row, { marginTop: space(2) }]}>
                    <Text style={{ fontFamily: font.mono, color: color.primaryText, fontSize: 12 }}>
                      {f.upload.row_count ?? "?"} rows · {f.upload.column_count ?? "?"} columns · {size(f.upload.size)}
                    </Text>
                  </View>
                </Card>
              )}
            </Pressable>
          ))
        )}
        {samples.length > 0 && (
          <>
            <H>Try a sample</H>
            <P muted>Fictional practice files — nothing real.</P>
            {samples.map((item) => (
              <Card key={item.id}>
                <Text style={{ fontWeight: "700", color: color.text, fontSize: 15 }}>{item.name}</Text>
                <Text style={[s.muted, { marginVertical: space(2) }]} numberOfLines={3}>
                  {item.description}
                </Text>
                <Button kind="secondary" label="Use this sample" onPress={() => sample(item)} disabled={!!busy} />
              </Card>
            ))}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
