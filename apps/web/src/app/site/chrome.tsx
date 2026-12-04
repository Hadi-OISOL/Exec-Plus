/* Use case: The header, brand mark and footer shared by every public page.
What it does: Renders the Osalytix mark, the site navigation with log-in and sign-up actions (light text on the hero field or dark text on paper-white pages), a skip link, and the footer with product, account and legal links. */

import Link from "next/link";
import styles from "./chrome.module.css";

export function BrandMark({ className = "" }: { className?: string }) {
  return <svg className={`${styles.mark} ${className}`} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
    <rect width="32" height="32" rx="9" className={styles.markTile} />
    <circle cx="16" cy="16" r="8" className={styles.markRing} />
    <circle cx="22.4" cy="11.2" r="3" className={styles.markSignal} />
  </svg>;
}

export function Brand({ onField = false }: { onField?: boolean }) {
  return <Link className={`${styles.brand} ${onField ? styles.onField : ""}`} href="/" aria-label="Osalytix home"><BrandMark /><span className={styles.brandWord}>Osalytix</span></Link>;
}

export function SiteHeader({ onField = false }: { onField?: boolean }) {
  return <>
    <a className={styles.skip} href="#main">Skip to content</a>
    <header className={`${styles.header} ${onField ? styles.onField : ""}`}>
      <Brand onField={onField} />
      <nav aria-label="Site" className={styles.links}>
        <Link href="/#features">Features</Link><Link href="/#how">How it works</Link><Link href="/#pricing">Plans</Link><Link href="/#questions">Questions</Link>
      </nav>
      <div className={styles.actions}>
        <Link href="/login" className={styles.login}>Log in</Link>
        <Link href="/signup" className={styles.signup}>Create account</Link>
      </div>
    </header>
  </>;
}

export function SiteFooter() {
  return <footer className={styles.footer}>
    <div className={styles.footerInner}>
      <div className={styles.footerBrand}>
        <Brand />
        <p>An AI data analyst. Every number is calculated from your data.</p>
      </div>
      <nav aria-label="Product"><h2>Product</h2><Link href="/#features">Features</Link><Link href="/#how">How it works</Link><Link href="/#pricing">Plans</Link><Link href="/#questions">Questions</Link></nav>
      <nav aria-label="Account"><h2>Account</h2><Link href="/login">Log in</Link><Link href="/signup">Create account</Link><Link href="/reset">Reset password</Link></nav>
      <nav aria-label="Legal"><h2>Legal</h2><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/security">Security</Link></nav>
    </div>
    <p className={styles.copy}>© {new Date().getFullYear()} Osalytix. Prices shown are placeholders during private preview.</p>
  </footer>;
}
