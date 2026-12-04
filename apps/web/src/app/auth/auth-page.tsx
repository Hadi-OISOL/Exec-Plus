/* Use case: Standalone sign-in, sign-up and reset pages outside the workspace shell.
What it does: Puts the shared account form in a glass card on the dark Osalytix field (live data lines and dotted grid) beside the oisol.ai hero headline and trust row, under the site navigation; once the API has set its session cookie, it sends the browser to the workspace. AuthShell is reused by the email-confirmation page. */

"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { AuthForm } from "./auth-form";
import type { AuthMode } from "./auth-form";
import { SiteFooter, SiteShell } from "@/app/site/chrome";
import { HeroField } from "@/app/site/hero-field";
import { Icon, OsalytixMark } from "@/app/site/icons";
import { SiteHeader } from "@/app/site/site-header";
import styles from "./auth.module.css";

const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export function AuthShell({ children }: { children: ReactNode }) {
  return <SiteShell>
    <SiteHeader />
    <main id="main" className={styles.page}>
      <HeroField />
      <div className="hero-bg" aria-hidden="true" />
      <div className={`wrap ${styles.layout}`}>
        <div className={styles.intro}>
          <span className="pill">AI-powered analytics</span>
          <p className={styles.claim}>Ask your data anything.<br /><span className="grad">Get answers you can trust.</span></p>
          <p className={`lead ${styles.introLead}`}>Osalytix reads your business data the way an analyst would. It shows you what stands out, answers your questions in plain language and backs every finding with the chart and evidence behind it.</p>
          <ul className="trust">
            <li><span className="t-ico"><Icon name="shield" /></span><span><b>No data copies</b><small>Your data stays in your environment</small></span></li>
            <li><span className="t-ico"><Icon name="quality" /></span><span><b>Double-checked findings</b><small>Every answer shows its evidence</small></span></li>
          </ul>
        </div>
        <div className={styles.card}>
          <div className={styles.cardMark}><OsalytixMark size={48} /></div>
          {children}
        </div>
      </div>
    </main>
    <SiteFooter />
  </SiteShell>;
}

export function AuthPage({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  return <AuthShell><AuthForm mode={mode} api={api} onSession={async () => router.push("/workspace")} /></AuthShell>;
}
