/* Use case: Pure arithmetic for resumable chunked uploads in the phone app.
What it does: Works out chunk byte ranges, chunk counts, the chunks still to send after a resume, a progress fraction for the bar, readable byte sizes and the hex form of a SHA-256 digest; it imports nothing so it can be checked with plain node. */

export const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

export function chunkCount(size: number, chunkSize: number): number {
  return size <= 0 ? 0 : Math.ceil(size / chunkSize);
}

export function chunkRange(index: number, chunkSize: number, size: number): [number, number] {
  return [index * chunkSize, Math.min(size, (index + 1) * chunkSize)];
}

export function remainingChunks(nextChunk: number, total: number): number[] {
  return Array.from({ length: Math.max(0, total - nextChunk) }, (_, i) => nextChunk + i);
}

export function progressFraction(received: number, size: number): number {
  return size <= 0 ? 0 : Math.min(1, Math.max(0, received / size));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
