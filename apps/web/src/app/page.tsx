/* Use case: The public Osalytix website at the root route.
What it does: Opens on an ultramarine field where the product answers a real sample question and traces the figure to its query, then shows what you can do (answers and charts, automatic dashboards, forecasts and what-ifs), the four stages from file to answer, how trust is built, the placeholder plans, common questions and the footer with the legal pages. */

import Link from "next/link";
import styles from "./page.module.css";
import { AnswerWindow } from "./site/answer-window";
import { Pricing } from "./site/pricing";
import { SiteFooter, SiteHeader } from "./site/chrome";

const capabilities = [
  {
    title: "Ask in plain words, get the number and the chart",
    text: "Type a question the way you would ask a colleague. Osalytix picks the right calculation, runs it on your rows and answers with the figure, a chart and a table you can open.",
    points: ["Totals, averages, rankings, comparisons and trends", "Follow-up questions keep the context", "Asks you when a request could mean two things"],
    visual: "ask",
  },
  {
    title: "A dashboard built for each file",
    text: "When a file arrives, a set of analysts reads it: quality, composition, segments, relationships, unusual values and trends. You get a dashboard made for that data, not a template.",
    points: ["Findings double-checked by a second query", "Unusual values flagged with the rows behind them", "Rebuild or pin what matters to you"],
    visual: "board",
  },
  {
    title: "Forecasts and what\u2011ifs, with their working",
    text: "Dated series are projected with measured error and compared with what actually arrived. A what-if states its assumption and computes the exact result.",
    points: ["Method and error shown with every forecast", "Explicit assumptions, never a hidden guess", "Saved results reopen exactly as they were"],
    visual: "forecast",
  },
] as const;

const extras = [
  ["Files of every common kind", "CSV, Excel, JSON, Parquet, SQLite, SPSS, Stata, SAS, XML and zipped versions, up to 500 MB each."],
  ["Live sources, read-only", "PostgreSQL, MySQL/MariaDB and SQL Server connections, plus Google Sheets import."],
  ["Chat history", "Reopen, rename and continue earlier conversations; each answer keeps its source."],
  ["Exports", "Download answers and dashboards as PDF, Excel, CSV evidence or images."],
  ["Teams and roles", "Invite teammates into private workspaces with the roles you choose."],
  ["Audit history", "Every question, answer and export is recorded for the workspace."],
] as const;

const stages = [
  ["Add a file or connect a database", "Upload a spreadsheet or point Osalytix at a read-only connection. Large files upload in the background."],
  ["Osalytix reads it and checks with you", "It profiles every column, suggests what each one means and asks about anything unclear, like a missing unit."],
  ["Ask in your own words", "English, Urdu and Roman Urdu are tested so far. Ambiguous requests get a clarifying question, not a guess."],
  ["Get the answer with its working", "Each answer shows the dataset version, the operation, the filters and the rows it read, and can be replayed later."],
] as const;

const trust = [
  ["Numbers from a read-only engine", "Every figure comes from a validated query executed against your data. The model never supplies or rounds a number."],
  ["Lineage on every answer", "Each answer carries the dataset version, operation, filters and row count, so a result can be replayed and checked months later."],
  ["Private by default", "Workspaces are separate. Only members you invite can see a workspace's files, answers and dashboards."],
  ["What the AI model sees", "The configured language model receives your question, column names and computed results so it can understand the request and word the answer. It never computes your numbers."],
] as const;

const questions = [
  ["Does the AI calculate the numbers?", "No. A language model only interprets your question and words the explanation. A read-only query engine computes every figure, and each answer shows the dataset, operation, filters and row count it used."],
  ["Which files and sources work?", "CSV, TSV, Excel (xlsx, xls, xlsb, ods), JSON and NDJSON, Parquet, SQLite, SPSS, Stata, SAS, XML and zipped versions of these, up to 500 MB per file. Read-only connections to PostgreSQL, MySQL/MariaDB and SQL Server, plus Google Sheets import, are included."],
  ["Which languages can I ask in?", "Ask in the language you think in; the answer's numbers always come from your data. It is tested so far with English, Urdu and Roman Urdu. When a request could mean more than one thing, Osalytix asks a clarifying question instead of guessing."],
  ["Who can see my data?", "Only members of your workspace, with the roles you give them. Every question, answer and export is recorded in the workspace audit history."],
  ["Can I trust a forecast?", "Forecasts are labelled estimates with their measured error and the method used. Osalytix never presents a projection as a fact, and compares it with actual values once they arrive."],
  ["What does it cost?", "Creating an account is free, with 5 GB of storage and files up to 500 MB. Paid plans with higher allowances are listed above; their prices are placeholders while the product is in private preview."],
] as const;

function Visual({ kind }: { kind: "ask" | "board" | "forecast" }) {
  if (kind === "ask") return <div className={styles.vAsk} aria-hidden="true">
    <p className={styles.vBubble}>Which product sold the most units last quarter?</p>
    <div className={styles.vReply}>
      <p>Feed sold the most units: <b>1,284</b></p>
      <div className={styles.vColumns}>{[46, 72, 100, 58].map((height, index) => <span key={index} style={{ height: `${height}%` }} className={height === 100 ? styles.vTop : undefined} />)}</div>
      <div className={styles.vLabels}><span>Seeds</span><span>Tools</span><span>Feed</span><span>Soil</span></div>
    </div>
  </div>;
  if (kind === "board") return <div className={styles.vBoard} aria-hidden="true">
    <div className={styles.vTile}><small>Rows checked</small><b>4,521</b></div>
    <div className={styles.vTile}><small>Unusual values</small><b>3</b></div>
    <div className={`${styles.vTile} ${styles.vWide}`}><small>Revenue by region</small><div className={styles.vRows}>{[100, 82, 64, 41].map((width, index) => <span key={index} style={{ width: `${width}%` }} />)}</div></div>
    <div className={`${styles.vTile} ${styles.vWide}`}><small>Monthly orders</small><svg viewBox="0 0 200 48" preserveAspectRatio="none"><polyline points="0,40 25,34 50,36 75,24 100,28 125,16 150,20 175,10 200,12" /></svg></div>
  </div>;
  return <div className={styles.vForecast} aria-hidden="true">
    <svg viewBox="0 0 320 140" preserveAspectRatio="none">
      <path className={styles.vBand} d="M200,76 L240,64 L280,54 L320,44 L320,88 L280,92 L240,90 L200,76 Z" />
      <polyline className={styles.vActual} points="0,110 25,100 50,104 75,90 100,94 125,80 150,84 175,72 200,76" />
      <polyline className={styles.vPredicted} points="200,76 240,77 280,73 320,66" />
      <line className={styles.vNow} x1="200" y1="10" x2="200" y2="132" />
    </svg>
    <p><span><span className={styles.vKeyActual} />Actual</span><span><span className={styles.vKeyForecast} />Forecast, with measured error</span></p>
  </div>;
}

export default function Home() {
  return (
    <div className={styles.site}>
      <div className={styles.field}>
        <SiteHeader onField />
        <section className={`${styles.frame} ${styles.hero}`} aria-labelledby="hero-heading">
          <div className={styles.heroText}>
            <h1 id="hero-heading" className={styles.heroLine}>The AI data analyst that shows its working.</h1>
            <p className={styles.lead}>Upload a spreadsheet or connect a database and ask in plain words. Osalytix answers with figures, charts, dashboards and forecasts in seconds, and every number is calculated from your rows by a read-only engine, never guessed.</p>
            <div className={styles.heroActions}>
              <Link href="/signup" className={`${styles.button} ${styles.buttonOnField}`}>Create a free account</Link>
              <a href="#how" className={`${styles.button} ${styles.buttonGhostOnField}`}>See how it works</a>
            </div>
            <p className={styles.langs}>Free to start · 5 GB storage · Ask in English, <span lang="ur" dir="rtl">اردو</span> or Roman Urdu</p>
          </div>
          <div className={styles.heroWindow}><AnswerWindow /></div>
        </section>
      </div>

      <main id="main">
        <section className={`${styles.frame} ${styles.section}`} id="features" aria-labelledby="features-heading">
          <div className={styles.sectionHead}>
            <h2 id="features-heading">From a file to a decision, without a formula</h2>
            <p>Everything below is in the product today. Try it with your own file in a free account.</p>
          </div>
          <div className={styles.capabilities}>
            {capabilities.map(item => (
              <article key={item.title} className={styles.capability}>
                <div className={styles.capabilityText}>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                  <ul>{item.points.map(point => <li key={point}>{point}</li>)}</ul>
                </div>
                <div className={styles.capabilityVisual}><Visual kind={item.visual} /></div>
              </article>
            ))}
          </div>
          <ul className={styles.extras} aria-label="Also included">
            {extras.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}
          </ul>
        </section>

        <section className={styles.band} id="how" aria-labelledby="how-heading">
          <div className={`${styles.frame} ${styles.section}`}>
            <div className={styles.sectionHead}>
              <h2 id="how-heading">How it works</h2>
              <p>Four stages, from your first file to an answer you can defend.</p>
            </div>
            <ol className={styles.stages}>
              {stages.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}
            </ol>
          </div>
        </section>

        <section className={styles.trustBand} id="trust" aria-labelledby="trust-heading">
          <div className={`${styles.frame} ${styles.section}`}>
            <div className={styles.sectionHead}>
              <h2 id="trust-heading">Built so you can check every number</h2>
              <p>Answers you can act on need a trail. Osalytix keeps one for every figure.</p>
            </div>
            <ul className={styles.trust}>
              {trust.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}
            </ul>
            <p className={styles.trustLinks}><Link href="/security">How we protect your data</Link><Link href="/privacy">Privacy notice</Link></p>
          </div>
        </section>

        <section className={`${styles.frame} ${styles.section}`} id="pricing" aria-labelledby="pricing-heading">
          <div className={styles.sectionHead}>
            <h2 id="pricing-heading">Plans</h2>
            <p>Prices are placeholders while Osalytix is in private preview. No payment is taken today.</p>
          </div>
          <Pricing />
        </section>

        <section className={`${styles.frame} ${styles.section} ${styles.faq}`} id="questions" aria-labelledby="questions-heading">
          <h2 id="questions-heading">Questions, answered</h2>
          <div className={styles.faqList}>
            {questions.map(([question, answer]) => (
              <details key={question} className={styles.faqItem}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className={styles.close} aria-labelledby="close-heading">
          <div className={styles.frame}>
            <h2 id="close-heading">Bring one file. Ask one question.</h2>
            <p>Accounts are free, with 5 GB of storage and files up to 500 MB.</p>
            <div className={styles.heroActions}>
              <Link href="/signup" className={`${styles.button} ${styles.buttonOnField}`}>Create a free account</Link>
              <Link href="/login" className={`${styles.button} ${styles.buttonGhostOnField}`}>Log in</Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
