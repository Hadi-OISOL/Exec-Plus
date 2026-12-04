/* Use case: Self-check for the phone app's account helpers.
What it does: Asserts token extraction from pasted links and raw text, recovery and verification modes (including the older live server that lacks them), resend replies and the profile resume position; run with node scripts/check-account.mjs. */

import assert from "node:assert/strict";
import { recoveryOf, resendReply, resumeIndex, tokenFrom, verificationOf } from "../src/account-values.ts";

const token = "AbCdEfGhIjKlMnOpQrStUvWxYz_0123456789-xyz";
assert.equal(tokenFrom(token), token);
assert.equal(tokenFrom(`  ${token}\n`), token);
assert.equal(tokenFrom(`https://example.test/verify?token=${token}`), token);
assert.equal(tokenFrom(`https://example.test/verify?a=1&token=${token}#top`), token);
assert.equal(tokenFrom(`osalytix://verify-email?token=${token}`), token);
assert.equal(tokenFrom("https://example.test/verify?token=short"), null);
assert.equal(tokenFrom("https://example.test/verify"), null);
assert.equal(tokenFrom("osalytix://auth?handoff=abc"), null);
assert.equal(tokenFrom("not a token at all"), null);
assert.equal(tokenFrom("https://example.test/verify?token=%E0%A4%A"), null);
assert.equal(tokenFrom(""), null);

assert.equal(recoveryOf({ password_recovery: "email_code" }), "email_code");
assert.equal(recoveryOf({ password_recovery: "operator_reset_code" }), "operator_reset_code");
assert.equal(recoveryOf({ local_registration_enabled: true }), "website");
assert.equal(recoveryOf(null), "website");

assert.equal(verificationOf({ email_verification: "required" }), "required");
assert.equal(verificationOf({ email_verification: "notice" }), "notice");
assert.equal(verificationOf({ email_verification: "off" }), "off");
assert.equal(verificationOf({}), "off");
assert.equal(verificationOf(undefined), "off");

assert.equal(resendReply(202, "Sent."), "Sent.");
assert.match(resendReply(202), /new link/);
assert.match(resendReply(429, "x"), /wait/);
assert.match(resendReply(503), /can't send email/);
assert.equal(resendReply(500, "Server said no."), "Server said no.");

const ids = ["preferred_name", "role", "industry"];
assert.equal(resumeIndex(ids, "industry"), 2);
assert.equal(resumeIndex(ids, "missing"), 0);
assert.equal(resumeIndex(ids, null), 0);
assert.equal(resumeIndex(ids, undefined), 0);

console.log("account helpers: ok");
