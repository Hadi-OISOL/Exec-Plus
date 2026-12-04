/* Use case: Confirms a new account's email address from the link in its welcome email.
What it does: Sends the link's one-time token to the API once, then shows the server's plain result with a way back to the workspace. */

"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { confirmEmail } from "../workspace/account-session";
import styles from "../auth/auth.module.css";

const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export function VerifyEmail() {
  const sent = useRef(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const token = new URLSearchParams(window.location.search).get("token") ?? "";
    const outcome = token ? confirmEmail(fetch, api, token) : Promise.resolve({ ok: false, message: "This link has no confirmation code. Open the link from your email again." });
    outcome.then(setResult).catch(() => setResult({ ok: false, message: "We could not reach Osalytix. Check your connection and open the link again." }));
  }, []);

  return <main className={styles.page}>
    <div className={styles.side}>
      <Link className={styles.brand} href="/" aria-label="Osalytix home"><span className={styles.mark} aria-hidden="true">O</span>Osalytix</Link>
      <section className={styles.card} aria-live="polite">
        <h1 className={styles.title}>{result === null ? "Confirming your email…" : result.ok ? "Email confirmed" : "We could not confirm this link"}</h1>
        {result && <p className={result.ok ? styles.lead : styles.error} role={result.ok ? "status" : "alert"}>{result.message}</p>}
        {result && <p className={styles.alt}><Link className={styles.link} href="/workspace">{result.ok ? "Open your workspace" : "Sign in to ask for a new link"}</Link></p>}
      </section>
    </div>
  </main>;
}
