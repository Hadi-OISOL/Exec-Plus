/* Use case: The public privacy notice route.
What it does: Explains, as a draft pending legal review, what Osalytix stores, where it is kept, what the configured language model receives, who can see workspace data, what this website stores in the browser and how to stop using the service. */

import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "../site/legal";

export const metadata: Metadata = { title: "Privacy — Osalytix (draft)", description: "How Osalytix handles your account, your files and your questions. Draft pending legal review." };

export default function Page() {
  return <LegalPage
    title="Privacy notice"
    summary="What Osalytix keeps about you and your data, where it is kept and who can see it."
    updated="4 December 2026"
    sections={[
      { id: "what", title: "What we store", body: <>
        <ul>
          <li><strong>Your account:</strong> email address, display name, a scrypt hash of your password (never the password itself), and the workspaces you belong to.</li>
          <li><strong>Your data:</strong> the files you upload or import, their versions, the column meanings you confirm, and the answers, charts, dashboards and forecasts you save.</li>
          <li><strong>Your conversations:</strong> the questions you ask and the answers given, so you can reopen and continue a chat. Only you can see your chats.</li>
          <li><strong>Optional profile and memory:</strong> answers to the get-to-know-you questions and notes you choose to save. You can skip these, change them or ask Osalytix to forget them.</li>
          <li><strong>Audit history:</strong> which action happened, when, by which account and on which item. Audit entries do not contain your data rows, file names, questions or passwords.</li>
        </ul>
      </> },
      { id: "where", title: "Where it is kept", body: <>
        <p>Account details and metadata are stored in a PostgreSQL database and uploaded files in object storage, both on servers run by the Osalytix operator. They are not sent to other services, except as described under <a href="#model">What the AI model receives</a> and when you choose to connect Google.</p>
        <p>The operator takes a daily backup of the database and stored files on the same servers. Backups are kept until the operator removes them.</p>
      </> },
      { id: "model", title: "What the AI model receives", body: <>
        <p>Osalytix uses a language model to understand your question and to word the explanation. The model never calculates or supplies a number; a read-only query engine computes every figure from your rows.</p>
        <p>To do its part, the language-model provider configured by the operator receives:</p>
        <ul>
          <li>your question and the earlier turns of the same chat;</li>
          <li>column names, types and other profile information about the file, not its rows;</li>
          <li>the computed results it needs to word an answer, which can include a value, a group label or a short quote from a document you asked about;</li>
          <li>your preferred name and, for wording only, profile preferences you chose to save.</li>
        </ul>
        <p>Sending sample cell values to the model for file summaries is switched off unless the operator enables it, and identifier or personal-looking columns are withheld even then. This is not anonymisation: avoid uploading data you are not allowed to share with the operator&apos;s model provider.</p>
      </> },
      { id: "who", title: "Who can see your data", body: <>
        <p>A workspace&apos;s files, answers and dashboards are visible only to its members, with the role (owner, admin or member) the owner gives them. Private items such as your chats, saved notes and private goals stay visible only to you, including to workspace admins.</p>
        <p>Osalytix staff accounts used for support and administration do not become workspace members and cannot open your files or analyses; the admin console shows metadata only.</p>
      </> },
      { id: "google", title: "Google sign-in and Sheets", body: <>
        <p>Google sign-in is optional and only available when the operator turns it on. It asks Google for your basic profile and email. Importing from Google Sheets asks only for access to the files you pick, and imports a one-time copy; stored Google tokens are encrypted.</p>
      </> },
      { id: "browser", title: "Cookies and browser storage", body: <>
        <p>Osalytix sets one sign-in cookie, <code>execplus_session</code>. It is HttpOnly (page scripts cannot read it), SameSite=Lax, and lasts up to eight hours. Short-lived cookies also protect the Google sign-in step.</p>
        <p>The web app keeps a few non-secret preferences in your browser, such as light or dark appearance, upload progress and an unfinished questionnaire. It never stores passwords or session tokens there.</p>
        <p>This website has no advertising or analytics trackers, and its fonts are served from Osalytix itself.</p>
      </> },
      { id: "choices", title: "Your choices", body: <>
        <ul>
          <li>Skip or change the profile questions, and ask Osalytix to forget saved memory, from your workspace.</li>
          <li>Delete your chats, saved items and documents.</li>
          <li>Disable your account from Team &amp; settings. This signs you out everywhere and revokes your keys; it does not delete stored files or history.</li>
          <li>To have uploaded datasets or your account data deleted, or to request a copy, contact the operator of your Osalytix workspace. Self-service deletion is not available yet.</li>
        </ul>
      </> },
      { id: "email", title: "Email", body: <p>Osalytix does not send you email today. It does not verify your mailbox; password reset uses a one-time code from your administrator.</p> },
      { id: "more", title: "More detail", body: <p>See <Link href="/security">Security</Link> for how accounts and data are protected, and <Link href="/terms">Terms</Link> for the conditions of use during private preview.</p> },
    ]}
  />;
}
