/* Use case: Sends large files from the phone to Osalytix in resumable pieces, like the website's upload tray.
What it does: Opens an upload session, reads the picked file one chunk at a time, hashes and sends each chunk with retries, remembers open sessions in secure storage so an upload can resume after the app was in the background or restarted, and finishes the session as a new file upload or a staged refresh candidate. */

import * as Crypto from "expo-crypto";
import { File, FileMode } from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import { API, ApiError, SITE, api, loadToken, type Upload } from "./api";
import { MAX_UPLOAD_BYTES, chunkRange, toHex } from "./upload-values";

export type Session = {
  id: string;
  dataset_id: string | null;
  chunk_size: number;
  size_bytes: number;
  received_bytes: number;
  next_chunk: number;
  total_chunks: number;
  status: string;
  error: { code: string; message: string } | null;
  upload: (Upload & { status?: string }) | null;
};

export type Pending = {
  sessionId: string;
  workspaceId: string;
  uri: string;
  name: string;
  size: number;
  contentType: string;
};

export type Progress = (received: number, size: number, phase: "uploading" | "processing") => void;

const KEY = "osalytix.uploads";
const running = new Set<string>();
const sessionsOf = (workspaceId: string) => `/workspaces/${workspaceId}/upload-sessions`;

async function readPending(): Promise<Pending[]> {
  try {
    const value = JSON.parse((await SecureStore.getItemAsync(KEY)) ?? "[]");
    return Array.isArray(value) ? value.filter((p) => p && typeof p.sessionId === "string") : [];
  } catch {
    return [];
  }
}

async function writePending(list: Pending[]) {
  await SecureStore.setItemAsync(KEY, JSON.stringify(list));
}

async function forget(sessionId: string) {
  await writePending((await readPending()).filter((p) => p.sessionId !== sessionId));
}

export async function pendingUploads(workspaceId: string): Promise<Pending[]> {
  return (await readPending()).filter((p) => p.workspaceId === workspaceId && !running.has(p.sessionId));
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function aborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new ApiError("Upload cancelled.", 499);
}

async function putChunk(path: string, bytes: Uint8Array, hash: string, signal?: AbortSignal): Promise<Session> {
  const token = await loadToken();
  const response = await fetch(API + path, {
    method: "PUT",
    headers: {
      Origin: SITE,
      Accept: "application/json",
      "Content-Type": "application/octet-stream",
      "X-Chunk-SHA256": hash,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: bytes as unknown as BodyInit,
    signal,
  });
  const text = await response.text();
  let parsed: { error?: { message?: string }; detail?: unknown } | null = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!response.ok) {
    const message = parsed?.error?.message ?? (typeof parsed?.detail === "string" ? parsed.detail : `Something went wrong (${response.status}).`);
    throw new ApiError(message, response.status);
  }
  return parsed as unknown as Session;
}

async function sendChunks(pending: Pending, session: Session, onProgress: Progress, signal?: AbortSignal) {
  const path = `${sessionsOf(pending.workspaceId)}/${session.id}`;
  const handle = new File(pending.uri).open(FileMode.ReadOnly);
  try {
    while (session.next_chunk < session.total_chunks && session.status === "open") {
      aborted(signal);
      const [start, end] = chunkRange(session.next_chunk, session.chunk_size, pending.size);
      handle.offset = start;
      const bytes = await handle.readBytes(end - start);
      if (bytes.length !== end - start) throw new ApiError("The file changed on this phone. Pick it again.", 409);
      const hash = toHex(new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes)));
      let progress: Session | null = null;
      for (let attempt = 0; !progress; attempt += 1) {
        try {
          progress = await putChunk(`${path}/chunks/${session.next_chunk}`, bytes, hash, signal);
        } catch (cause) {
          aborted(signal);
          const status = cause instanceof ApiError ? cause.status : 0;
          if (attempt >= 3 || (status >= 400 && status < 500 && status !== 408 && status !== 429)) throw cause;
          await wait(500 * 2 ** attempt);
        }
      }
      Object.assign(session, progress);
      onProgress(session.received_bytes, pending.size, "uploading");
    }
  } finally {
    handle.close();
  }
}

async function finishUpload(pending: Pending, session: Session, onProgress: Progress, signal?: AbortSignal): Promise<Upload> {
  const done = await api<{ upload: (Upload & { status?: string }) | null; status: string; session: Session }>(
    `${sessionsOf(pending.workspaceId)}/${session.id}/complete`,
    { method: "POST" },
  );
  await forget(session.id);
  return settle(pending, done.upload ?? done.session.upload, done.session, onProgress, signal);
}

async function settle(
  pending: Pending,
  first: (Upload & { status?: string }) | null,
  session: Session,
  onProgress: Progress,
  signal?: AbortSignal,
): Promise<Upload> {
  let upload = first;
  onProgress(pending.size, pending.size, "processing");
  while (!upload || upload.status === "processing") {
    aborted(signal);
    await wait(3000);
    if (!upload) {
      const latest = await api<Session>(`${sessionsOf(pending.workspaceId)}/${session.id}`);
      if (latest.status === "failed") throw new ApiError(latest.error?.message ?? "We could not read this file.", 422);
      upload = latest.upload;
    } else {
      upload = await api<Upload & { status?: string }>(`/workspaces/${upload.workspace_id}/datasets/${upload.dataset_id}/uploads/${upload.id}`);
    }
  }
  if (upload.status === "failed") throw new ApiError("We could not read this file. Check its format and try again.", 422);
  return upload;
}

async function open(workspaceId: string, name: string, size: number, contentType: string, datasetId?: string) {
  if (size > MAX_UPLOAD_BYTES) throw new ApiError("This file is too large. Files can be up to 500 MB.", 413);
  if (size <= 0) throw new ApiError("The file is empty.", 422);
  return api<Session>(sessionsOf(workspaceId), {
    body: { filename: name, size_bytes: size, content_type: contentType, purpose: "upload", ...(datasetId ? { dataset_id: datasetId } : {}) },
  });
}

export async function uploadFile(
  file: Omit<Pending, "sessionId">,
  onProgress: Progress,
  signal?: AbortSignal,
  datasetId?: string,
): Promise<Upload> {
  const session = await open(file.workspaceId, file.name, file.size, file.contentType, datasetId);
  const pending = { ...file, sessionId: session.id };
  await writePending([...(await readPending()), pending]);
  return run(pending, session, onProgress, signal);
}

export async function resumeUpload(pending: Pending, onProgress: Progress, signal?: AbortSignal): Promise<Upload> {
  if (!new File(pending.uri).exists) {
    await cancelUpload(pending);
    throw new ApiError("The phone no longer has this file. Pick it again to upload it.", 410);
  }
  const session = await api<Session>(`${sessionsOf(pending.workspaceId)}/${pending.sessionId}`);
  if (session.status === "completed" || session.status === "processing") {
    await forget(pending.sessionId);
    return settle(pending, session.upload, session, onProgress, signal);
  }
  if (session.status !== "open") {
    await forget(pending.sessionId);
    throw new ApiError(session.error?.message ?? "This upload can no longer be resumed. Upload the file again.", 409);
  }
  onProgress(session.received_bytes, pending.size, "uploading");
  return run(pending, session, onProgress, signal);
}

async function run(pending: Pending, session: Session, onProgress: Progress, signal?: AbortSignal): Promise<Upload> {
  running.add(pending.sessionId);
  try {
    await sendChunks(pending, session, onProgress, signal);
    return await finishUpload(pending, session, onProgress, signal);
  } catch (cause) {
    if (signal?.aborted && session.status === "open") await cancelUpload(pending);
    throw cause;
  } finally {
    running.delete(pending.sessionId);
  }
}

export async function cancelUpload(pending: Pick<Pending, "sessionId" | "workspaceId">) {
  await forget(pending.sessionId);
  await api(`${sessionsOf(pending.workspaceId)}/${pending.sessionId}`, { method: "DELETE" }).catch(() => undefined);
}

export async function stageRefreshFile<T>(
  file: Omit<Pending, "sessionId">,
  datasetPath: string,
  datasetId: string,
  options: Record<string, unknown>,
  onProgress: Progress,
  signal?: AbortSignal,
): Promise<T> {
  const session = await open(file.workspaceId, file.name, file.size, file.contentType, datasetId);
  const pending = { ...file, sessionId: session.id };
  try {
    await sendChunks(pending, session, onProgress, signal);
  } catch (cause) {
    await cancelUpload(pending);
    throw cause;
  }
  onProgress(file.size, file.size, "processing");
  return api<T>(`${datasetPath}/refresh/candidates/from-upload-session`, { body: { ...options, session_id: session.id } });
}
