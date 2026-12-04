/* Use case: Self-check for the phone app's upload chunk maths.
What it does: Asserts chunk counts, byte ranges, resume lists, progress fractions and hex digests with plain node (run: node scripts/check-upload.mjs). */

import assert from "node:assert/strict";
import { MAX_UPLOAD_BYTES, chunkCount, chunkRange, formatBytes, progressFraction, remainingChunks, toHex } from "../src/upload-values.ts";

const MiB = 1024 * 1024;
assert.equal(MAX_UPLOAD_BYTES, 524288000);
assert.equal(chunkCount(0, 8 * MiB), 0);
assert.equal(chunkCount(1, 8 * MiB), 1);
assert.equal(chunkCount(8 * MiB, 8 * MiB), 1);
assert.equal(chunkCount(8 * MiB + 1, 8 * MiB), 2);
assert.equal(chunkCount(MAX_UPLOAD_BYTES, 8 * MiB), 63);
assert.deepEqual(chunkRange(0, 10, 25), [0, 10]);
assert.deepEqual(chunkRange(2, 10, 25), [20, 25]);
assert.deepEqual(chunkRange(1, 10, 20), [10, 20]);
assert.deepEqual(remainingChunks(0, 3), [0, 1, 2]);
assert.deepEqual(remainingChunks(2, 3), [2]);
assert.deepEqual(remainingChunks(3, 3), []);
assert.deepEqual(remainingChunks(5, 3), []);
assert.equal(progressFraction(0, 0), 0);
assert.equal(progressFraction(5, 10), 0.5);
assert.equal(progressFraction(20, 10), 1);
assert.equal(toHex(new Uint8Array([0, 15, 16, 255])), "000f10ff");
assert.equal(formatBytes(10), "1 KB");
assert.equal(formatBytes(1536 * 1024), "1.5 MB");
assert.equal(formatBytes(MAX_UPLOAD_BYTES), "500.0 MB");
assert.equal(formatBytes(2 * 1024 ** 3), "2.0 GB");
console.log("check-upload: ok");
