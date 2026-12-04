/* Use case: Quick self-check for the phone app's background chat job helpers.
What it does: Asserts stage labels, finished-job detection, event merging, real-step summaries and newer-job selection; run with `node scripts/check-chat-job.mjs`. */

import assert from "node:assert/strict";
import {
  activityStages,
  eventStatusLabel,
  isTerminalJob,
  jobHeadline,
  jobsUnavailable,
  keepNewer,
  mergeJobEvents,
  stageLabel,
} from "../src/chat-job-values.ts";

const job = (over = {}) => ({ id: "j", thread_id: "t", turn_id: "u", status: "running", updated_at: "2026-12-01T10:00:00Z", current_stage: "planning", cancel_requested: false, ...over });
const ev = (sequence, stage, status) => ({ sequence, stage, status, created_at: "2026-12-01T10:00:00Z" });

assert.equal(stageLabel("planning"), "Interpreting your question");
assert.equal(stageLabel("made_up"), "Waiting for a recorded activity update");
assert.equal(stageLabel(null), "Waiting for a recorded activity update");

assert.equal(isTerminalJob(job({ status: "succeeded" })), true);
assert.equal(isTerminalJob(job({ status: "expired" })), true);
assert.equal(isTerminalJob(job()), false);

assert.equal(jobHeadline(job()), "Interpreting your question");
assert.equal(jobHeadline(job({ cancel_requested: true })), "Stopping — waiting for the worker to confirm");
assert.equal(jobHeadline(job({ status: "queued" })), "Waiting for a worker");
assert.equal(jobHeadline(job({ status: "failed" })), "Request failed");

const merged = mergeJobEvents([ev(2, "planning", "started")], [ev(1, "authorizing", "completed"), ev(2, "planning", "completed")]);
assert.deepEqual(merged.map((e) => [e.sequence, e.status]), [[1, "completed"], [2, "started"]]);

const steps = activityStages([ev(1, "planning", "started"), ev(3, "planning", "completed"), ev(2, "invented", "started"), ev(4, "executing_query", "weird")]);
assert.deepEqual(steps.map((e) => [e.stage, e.status]), [["planning", "completed"]]);
assert.equal(eventStatusLabel("completed"), "Done");
assert.equal(eventStatusLabel("weird"), "Status unavailable");

const done = job({ status: "succeeded", updated_at: "2026-12-01T10:00:05Z" });
assert.equal(keepNewer(done, job({ updated_at: "2026-12-01T10:00:09Z" })), done);
const older = job({ updated_at: "2026-12-01T10:00:00Z" });
assert.equal(keepNewer(job({ updated_at: "2026-12-01T10:00:09Z" }), older).updated_at, "2026-12-01T10:00:09Z");
assert.equal(keepNewer(job({ cancel_requested: true }), job({ updated_at: "2026-12-01T10:00:09Z" })).cancel_requested, true);
assert.equal(keepNewer(null, older), older);

assert.equal(jobsUnavailable(503), true);
assert.equal(jobsUnavailable(403), false);

console.log("chat job helpers: ok");
