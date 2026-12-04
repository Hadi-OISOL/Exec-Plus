/* Use case: The public terms-of-use route.
What it does: States, as a draft pending legal review, the conditions for using Osalytix during private preview: the service as offered, account responsibilities, your data and permissions, how to read AI-worded answers and forecasts, placeholder prices, availability and changes. */

import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "../site/legal";

export const metadata: Metadata = { title: "Terms — Osalytix (draft)", description: "Conditions for using Osalytix during private preview. Draft pending legal review." };

export default function Page() {
  return <LegalPage
    title="Terms of use"
    summary="The conditions for using Osalytix while it is in private preview."
    updated="4 December 2026"
    sections={[
      { id: "service", title: "The service", body: <p>Osalytix lets you upload files or connect read-only sources, ask questions in plain language and receive answers, charts, dashboards, forecasts and what-if results calculated from your data. It is in private preview: features may change, and the service may be unavailable at times.</p> },
      { id: "account", title: "Your account", body: <ul>
        <li>Keep your password private; you are responsible for activity under your account.</li>
        <li>Your email address is your account name. Osalytix does not verify it.</li>
        <li>Workspace owners decide who joins their workspace and with which role.</li>
      </ul> },
      { id: "data", title: "Your data", body: <>
        <p>You keep your rights in the data you upload. You give Osalytix permission to store and process it only to provide the service to you and your workspace, as described in the <Link href="/privacy">Privacy notice</Link>.</p>
        <p>Only upload or connect data you are allowed to use and to share with the operator and its configured language-model provider. Do not upload data you are not permitted to process.</p>
      </> },
      { id: "answers", title: "How to read answers", body: <ul>
        <li>Numbers are calculated by a read-only engine from the data you provided. They are only as accurate as that data and the meanings you confirm.</li>
        <li>Explanations are worded by a language model and can be imperfect. Check the evidence shown with each answer before you act on it.</li>
        <li>Forecasts are labelled estimates with their measured error. What-if results apply the assumption you state; neither is a promise about the future or a causal claim.</li>
        <li>Osalytix does not give financial, legal, medical or other professional advice.</li>
      </ul> },
      { id: "use", title: "Acceptable use", body: <p>Do not try to access other people&apos;s workspaces or data, disrupt the service, get around usage limits or upload anything unlawful.</p> },
      { id: "prices", title: "Plans and prices", body: <p>Prices shown on the website are placeholders during private preview. No payment is collected and there is no subscription. Usage allowances for each plan are shown in your workspace.</p> },
      { id: "ending", title: "Stopping use", body: <p>You can disable your account at any time from Team &amp; settings. The operator may suspend accounts that break these terms. Ask the operator if you want stored data deleted.</p> },
      { id: "changes", title: "Changes to these terms", body: <p>These terms are a draft and will change before they are published as a final legal document. The date at the top shows the latest update. See also <Link href="/security">Security</Link>.</p> },
    ]}
  />;
}
