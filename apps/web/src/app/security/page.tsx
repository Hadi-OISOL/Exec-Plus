/* Use case: The public security overview route.
What it does: Describes, as a draft pending legal review, how Osalytix computes numbers, protects accounts and sessions, isolates workspaces, connects to sources read-only, sets browser security headers, records audit history and backs up data, and lists what is not yet in place. */

import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "../site/legal";

export const metadata: Metadata = { title: "Security — Osalytix (draft)", description: "How Osalytix protects accounts and data. Draft pending legal review." };

export default function Page() {
  return <LegalPage
    title="Security"
    summary="How Osalytix protects your account and your data today, and what is still on the list."
    updated="4 December 2026"
    sections={[
      { id: "numbers", title: "Numbers you can check", body: <>
        <p>Every figure comes from one validated, read-only query that a query engine runs on a snapshot of your data, with outside access switched off. The language model only interprets the question and words the answer; it never supplies or rounds a number.</p>
        <p>Each answer records the dataset version, operation, filters and rows read, so it can be replayed and checked later.</p>
      </> },
      { id: "accounts", title: "Accounts and sign-in", body: <ul>
        <li>Passwords must be 15 to 128 characters and are stored only as scrypt hashes.</li>
        <li>Sign-up, sign-in and password changes are rate-limited per account and per network address.</li>
        <li>The session cookie is HttpOnly and SameSite=Lax, marked Secure over HTTPS, and expires after at most eight hours. Requests that use it must carry a special request header, which blocks cross-site form attacks.</li>
        <li>Signing in replaces your previous session cookie; disabling your account signs you out everywhere and revokes your keys.</li>
      </ul> },
      { id: "isolation", title: "Workspaces and roles", body: <>
        <p>Every lookup and change is scoped to a workspace, and permissions are checked before any query runs or any document is searched. Roles are owner, admin and member. Private chats, notes and goals are visible only to their owner.</p>
        <p>Staff accounts for support and administration are separate and do not grant access to workspace data.</p>
      </> },
      { id: "sources", title: "Files and connected sources", body: <ul>
        <li>Uploads are limited to 500 MB per file, with a per-person storage allowance.</li>
        <li>Database connections (PostgreSQL, MySQL/MariaDB, SQL Server) are read-only and time-limited. Connector passwords and tokens are encrypted at rest and never shown back or written to logs.</li>
        <li>Google access is limited to sign-in details and the Sheets you pick.</li>
      </ul> },
      { id: "web", title: "Browser protections", body: <p>The API answers with no-store caching, no content sniffing, no framing, no referrer and a strict content security policy, and adds HSTS over HTTPS. The website blocks framing of its pages (shared dashboards can be embedded only by an approved site) and loads no third-party trackers.</p> },
      { id: "records", title: "Audit history and logs", body: <p>The workspace audit history records which action happened, when, by whom and on which item. Neither audit entries nor service logs contain your data rows, questions, model replies or credentials.</p> },
      { id: "backups", title: "Backups", body: <p>The database and stored files are backed up daily with checksums, and restoring a backup into a separate environment has been rehearsed. Backups currently stay on the same server; automatic off-site copies and a fixed retention period are not yet in place.</p> },
      { id: "limits", title: "What is not in place yet", body: <ul>
        <li>No independent security audit or certification has been completed.</li>
        <li>No automatic off-site backup or documented retention period.</li>
        <li>No self-service account or dataset deletion; the operator handles these requests.</li>
        <li>Prices on the website are placeholders; there is no billing system.</li>
      </ul> },
      { id: "report", title: "Reporting a problem", body: <p>If you think you have found a security problem, tell the operator of your workspace through Support inside Osalytix. Please do not test against other people&apos;s data. See also the <Link href="/privacy">Privacy notice</Link>.</p> },
    ]}
  />;
}
