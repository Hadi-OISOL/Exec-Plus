/* Use case: Shared layout for the public Privacy, Terms and Security pages.
What it does: Renders, in the Osalytix brand shell, the site header, a visible "Draft, pending legal review" notice, the page title with its last-updated date, a section list for quick jumping, the sections themselves and the site footer. */

import type { ReactNode } from "react";
import { SiteFooter, SiteShell } from "./chrome";
import { SiteHeader } from "./site-header";
import styles from "./legal.module.css";

export type LegalSection = { id: string; title: string; body: ReactNode };

export function LegalPage({ title, summary, updated, sections }: { title: string; summary: string; updated: string; sections: LegalSection[] }) {
  return <SiteShell>
    <SiteHeader />
    <main id="main" className={styles.main}>
      <p className={styles.draft} role="note"><strong>Draft, pending legal review.</strong> This page describes how Osalytix works today. It is not yet a final legal document and may change before it is published as one.</p>
      <h1>{title}</h1>
      <p className={styles.summary}>{summary}</p>
      <p className={styles.updated}>Last updated {updated}</p>
      <nav aria-label="On this page" className={styles.toc}>
        <ol>{sections.map(section => <li key={section.id}><a href={`#${section.id}`}>{section.title}</a></li>)}</ol>
      </nav>
      {sections.map(section => <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className={styles.section}>
        <h2 id={`${section.id}-title`}>{section.title}</h2>
        {section.body}
      </section>)}
    </main>
    <SiteFooter />
  </SiteShell>;
}
