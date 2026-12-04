/* Use case: Standalone sign-in, sign-up and reset pages outside the workspace shell.
What it does: Puts the shared account form under the brand in a white column beside an ultramarine panel that shows one real example answer from the sample file; once the API has set its session cookie, it sends the browser to the workspace. */

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthForm } from "./auth-form";
import type { AuthMode } from "./auth-form";
import { AnswerWindow } from "@/app/site/answer-window";
import { Brand } from "@/app/site/chrome";
import styles from "./auth.module.css";

const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export function AuthPage({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  return <main className={styles.page}>
    <div className={styles.side}>
      <Brand />
      <div className={styles.card}>
        <AuthForm mode={mode} api={api} onSession={async () => router.push("/workspace")} />
      </div>
      <p className={styles.foot}><span>© {new Date().getFullYear()} Osalytix</span><Link href="/">Home</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/security">Security</Link></p>
    </div>
    <aside className={styles.panel} aria-label="What Osalytix does">
      <p className={styles.claim}>Ask your data. Every number is calculated, never guessed.</p>
      <div className={styles.window}><AnswerWindow compact /></div>
    </aside>
  </main>;
}
