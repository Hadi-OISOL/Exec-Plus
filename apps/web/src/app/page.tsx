/* Use case: The public Osalytix website at the root route, matching the owner's oisol.ai/osalytix page.
What it does: Opens on the dark navy hero with the live data-lines field, the 3D Osalytix mark on its orb with orbit lines and glass chips, the headline, trust row and Sign up / Log in actions; then the feature ribbon, the interactive sample-data agent window, features, how it works, security, who it is for, the placeholder plans, the FAQ, a closing sign-up call and the OISOL footer. */

import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import styles from "./page.module.css";
import { SiteFooter, SiteShell } from "./site/chrome";
import { Demo } from "./site/demo";
import { HeroField } from "./site/hero-field";
import { HeroMark } from "./site/hero-mark";
import { Icon } from "./site/icons";
import type { IconName } from "./site/icons";
import { Pricing } from "./site/pricing";
import { SiteHeader } from "./site/site-header";

const description = "Osalytix is AI-powered analytics. Ask your business data questions in plain language and get answers you can verify, while your data stays in your own environment.";

export const metadata: Metadata = {
  title: "Osalytix | AI analytics that answers your business questions",
  description,
  openGraph: { title: "Osalytix | AI analytics that answers your business questions", description, siteName: "OISOL", type: "website" },
};

const trust: [IconName, string, string][] = [
  ["shield", "No data copies", "Your data stays in your environment"],
  ["quality", "Double-checked findings", "Every answer shows its evidence"],
  ["toggle", "Simple or Expert", "Built for leaders and analysts"],
];

const ribbon = ["Instant analyst overview", "Plain-language questions", "Evidence behind every answer", "What-if scenarios", "Data quality checks", "Your data stays in your environment"];

const features: [IconName, string, string][] = [
  ["eye", "Instant analyst overview", "Highlights, composition, group comparisons, distributions and relationships, ready as soon as your data loads."],
  ["chat", "Ask in plain language", "Type the question you would ask a colleague. Start from suggested questions or ask your own."],
  ["evidence", "Evidence behind every answer", "Every finding comes with its chart, the table behind it and a short explanation of why it matters."],
  ["flask", "What-if scenarios", "Change a measure and see what happens, so you can test an idea before you act on it."],
  ["quality", "Built-in data quality checks", "Spot empty cells, repeated rows and constant fields before they lead you to the wrong answer."],
  ["toggle", "Simple or Expert mode", "Plain answers for business leaders; more depth and detail for analysts. Switch any time."],
];

const steps = [
  ["Connect your data", "Upload a file or connect to where your data already lives, such as BigQuery."],
  ["Review the overview", "Osalytix lays out what stands out, with every finding checked and explained."],
  ["Ask and explore", "Ask follow-up questions in plain language and dig into the evidence."],
  ["Decide with confidence", "Run what-if scenarios and take a verified answer into your next decision."],
] as const;

const audiences = [
  ["Leaders", "Business owners & executives", "Get straight answers about performance without waiting for a report or learning a BI tool."],
  ["Analysts", "Analysts & data teams", "Skip the first pass. Start from a checked overview and spend your time on the questions that matter."],
  ["Operations", "Operations, sales & finance", "Compare regions, products and periods, and test what-if ideas before committing."],
] as const;

const faqs: [string, ReactNode][] = [
  ["How is Osalytix different from a dashboard tool?", "Dashboards show what someone decided to build in advance. Osalytix analyses your data for you, surfaces what stands out and lets you ask new questions in plain language, with the evidence for every answer."],
  ["Which data can I use?", "You can start with a file or connect to where your data already lives, such as BigQuery. Contact us about other data sources."],
  ["Does Osalytix store or copy my data?", "No. Your data stays in its existing environment. Osalytix processes it to generate insights but does not store or copy it."],
  ["Do I need to be a data analyst?", "No. Simple mode gives clear answers in plain language. Expert mode adds more depth for analysts."],
  ["Can I try it?", <>Yes. <Link className={styles.inline} href="/signup">Sign up</Link> for a free account and try Osalytix on your own data.</>],
  ["Who makes Osalytix?", "Osalytix is built and supported by OISOL (Open Integrated Solutions Inc.)."],
];

function Lines({ lines }: { lines: ReactNode[] }) {
  return <>{lines.map((line, i) => <span key={i} className="ln"><span style={{ "--i": i } as CSSProperties}>{line}</span></span>)}</>;
}

function Head({ eyebrow, id, lines, lead }: { eyebrow: string; id: string; lines: string[]; lead: string }) {
  return <div className="sec-head reveal">
    <div>
      <span className="eyebrow">{eyebrow}</span>
      <h2 id={id} className="fx-split"><Lines lines={lines} /></h2>
    </div>
    <p className="lead">{lead}</p>
  </div>;
}

export default function Home() {
  return <SiteShell>
    <SiteHeader />
    <main id="main" className="landing">
      <section className="hero" aria-labelledby="hero-title">
        <HeroField />
        <div className="hero-bg" aria-hidden="true" />
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <span className="pill">AI-powered analytics</span>
            <h1 id="hero-title" className="fx-split"><Lines lines={["Ask your data anything.", <span key="g" className="grad">Get answers you can trust.</span>]} /></h1>
            <p className="lead">Osalytix reads your business data the way an analyst would. It shows you what stands out, answers your questions in plain language and backs every finding with the chart and evidence behind it.</p>
            <div className="hero-ctas">
              <Link href="/signup" className="btn btn-primary">Sign up <Icon name="arrow" /></Link>
              <Link href="/login" className="btn btn-outline">Log in</Link>
            </div>
            <ul className="trust">
              {trust.map(([icon, title, text]) => <li key={title}><span className="t-ico"><Icon name={icon} /></span><span><b>{title}</b><small>{text}</small></span></li>)}
            </ul>
          </div>
          <div className="stage">
            <div className="orb" aria-hidden="true">
              <div className="orb-core" />
              <svg className="orbits" viewBox="0 0 400 400"><g fill="none" strokeWidth="1">
                <ellipse cx="200" cy="200" rx="185" ry="70" transform="rotate(-24 200 200)" /><ellipse cx="200" cy="200" rx="185" ry="70" transform="rotate(36 200 200)" />
                <ellipse cx="200" cy="200" rx="160" ry="160" strokeDasharray="2 7" /><ellipse cx="200" cy="200" rx="185" ry="95" transform="rotate(84 200 200)" /></g></svg>
              <span className="spark s1" /><span className="spark s2" /><span className="spark s3" />
            </div>
            <HeroMark />
            <a href="#features" className="glass-chip g1"><span className="m-ico c-ai"><Icon name="eye" /></span><span><b>Instant overview</b><small>What stands out, at a glance</small></span></a>
            <a href="#features" className="glass-chip g2"><span className="m-ico c-ovetra"><Icon name="chat" /></span><span><b>Ask in plain language</b><small>Simple or Expert mode</small></span></a>
            <a href="#security" className="glass-chip g3"><span className="m-ico c-ai"><Icon name="shield" /></span><span><b>Your data stays put</b><small>Processed, never copied</small></span></a>
          </div>
        </div>
      </section>

      <div className="ribbon" aria-hidden="true">
        <div className="ribbon-track">{[...ribbon, ...ribbon].map((item, i) => <span key={i}>{item}</span>)}</div>
      </div>

      <section id="demo" className="demo-sec" aria-labelledby="overview-title">
        <div className="wrap">
          <Head eyebrow="01 / Try the analyst overview" id="overview-title" lines={["See what stands out", "the moment your data loads."]} lead="No dashboards to build first. Pick a sample dataset, then ask a question. Osalytix answers in plain language and shows the chart and evidence behind it." />
          <div className="reveal"><Demo /></div>
          <ul className="check-list demo-points">
            <li><Icon name="check" /><span><b>Highlights and group comparisons:</b> which segments lead, lag or differ.</span></li>
            <li><Icon name="check" /><span><b>Distributions and relationships:</b> how values spread and which measures move together.</span></li>
            <li><Icon name="check" /><span><b>Data quality:</b> empty cells, repeated rows and constant fields, flagged up front.</span></li>
          </ul>
        </div>
      </section>

      <section id="features" className="approach" aria-labelledby="features-title">
        <div className="wrap">
          <Head eyebrow="02 / Features" id="features-title" lines={["Analytics that explains itself."]} lead="Everything you need to go from a question to a decision, with the reasoning visible at every step." />
          <div className="features">
            {features.map(([icon, title, text]) => <article key={title} className="feature reveal"><div className="f-ico"><Icon name={icon} size={22} /></div><h3>{title}</h3><p>{text}</p></article>)}
          </div>
        </div>
      </section>

      <section id="how" aria-labelledby="how-title">
        <div className="wrap">
          <Head eyebrow="03 / How it works" id="how-title" lines={["From raw data to a clear decision."]} lead="Four steps, with no data migration project in the middle." />
          <ol className={`steps ${styles.list}`}>
            {steps.map(([title, text]) => <li key={title} className="step reveal"><h3>{title}</h3><p>{text}</p></li>)}
          </ol>
        </div>
      </section>

      <section id="security" className="section-tight" aria-labelledby="security-title">
        <div className="wrap">
          <div className="callout reveal">
            <div className="c-ico"><Icon name="shield" size={26} /></div>
            <div>
              <h3 id="security-title">Your data stays where it lives.</h3>
              <p>Osalytix works on your data in its existing environment, such as BigQuery. It processes the data to generate insights, but it does not store it, copy it or move it into a separate data store.</p>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="who-title">
        <div className="wrap">
          <Head eyebrow="04 / Who it's for" id="who-title" lines={["Built for the people who make the call."]} lead="Whether you want a quick answer or want to see the working, Osalytix fits how you think." />
          <div className="aud-grid">
            {audiences.map(([tag, title, text]) => <div key={tag} className="aud reveal"><span className="tag">{tag}</span><h3>{title}</h3><p>{text}</p></div>)}
          </div>
        </div>
      </section>

      <section id="pricing" className="section-tight" aria-labelledby="pricing-title">
        <div className="wrap">
          <Head eyebrow="05 / Plans" id="pricing-title" lines={["Start free. Grow when you need to."]} lead="Prices are placeholders while Osalytix is in private preview. No payment is taken today." />
          <Pricing />
        </div>
      </section>

      <section id="faq" aria-labelledby="faq-title">
        <div className="wrap faq-grid">
          <div className="reveal">
            <span className="eyebrow">Questions</span>
            <h2 id="faq-title" className="fx-split"><Lines lines={["Good questions.", "Straight answers."]} /></h2>
          </div>
          <div className="reveal">
            {faqs.map(([question, answer]) => <details key={question}>
              <summary>{question}<span className="pm" aria-hidden="true" /></summary>
              <p>{answer}</p>
            </details>)}
          </div>
        </div>
      </section>

      <section id="get-started" className="section-tight" aria-labelledby="start-title">
        <div className="wrap">
          <div className="cta-band reveal">
            <span className="eyebrow">Sign up</span>
            <h2 id="start-title">See Osalytix<br />on your own data.</h2>
            <p>Create a free account, add a file and ask your first question. If you already have an account, log in to pick up where you left off.</p>
            <div className="hero-ctas">
              <Link href="/signup" className="btn btn-primary">Sign up <Icon name="arrow" /></Link>
              <Link href="/login" className="btn btn-outline">Log in</Link>
            </div>
          </div>
        </div>
      </section>
    </main>
    <SiteFooter />
  </SiteShell>;
}
