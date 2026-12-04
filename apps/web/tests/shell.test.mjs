/* Use case: Verifies the public website follows the owner's oisol.ai/osalytix page and its account-first calls to action.
What it does: Checks the landing keeps the oisol.ai hero copy and SAMPLE DATA demo, links to the login and sign-up pages, offers no demo request, contact form or mailto, hides engineering state, and that the nav and footer point at Log in, Sign up and oisol.ai. */

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = path => readFile(new URL(path, import.meta.url), "utf8");
const page = await read("../src/app/page.tsx");
const header = await read("../src/app/site/site-header.tsx");
const chrome = await read("../src/app/site/chrome.tsx");
const demo = await read("../src/app/site/demo.tsx");
const site = [page, header, chrome, demo].join("\n");

test("the website keeps the oisol.ai Osalytix hero and sample demo", () => {
  assert.match(page, /Ask your data anything\./);
  assert.match(page, /Get answers you can trust\./);
  assert.match(page, /AI-powered analytics/);
  assert.match(demo, /SAMPLE DATA/);
});

test("the website links to the account pages and hides engineering state", () => {
  assert.match(page, /href="\/login"/);
  assert.match(page, /href="\/signup"/);
  assert.match(header, /Log in/);
  assert.match(header, /Sign up/);
  assert.match(chrome, /https:\/\/oisol\.ai\//);
  assert.doesNotMatch(page, /evaluation gates|phase|Explore the foundation|Open your workspace/i);
});

test("the website never asks for a demo request, contact form or email draft", () => {
  assert.doesNotMatch(site, /Request a demo|mailto:|<form/i);
});
