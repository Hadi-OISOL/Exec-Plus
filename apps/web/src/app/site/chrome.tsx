/* Use case: The brand, shell and footer shared by every public page, in the oisol.ai Osalytix look.
What it does: Wraps a page in the .osx brand root with the icon sprite and effects, renders the Osalytix mark and "Osalytix | by OISOL" brand, and the footer that names Osalytix as an OISOL product with links to oisol.ai, the account pages and the legal pages. */

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import "./brand.css";
import { OsalytixMark, Sprite } from "./icons";
import { SiteEffects } from "./site-effects";

export function BrandMark({ className = "" }: { className?: string }) {
  return <OsalytixMark size={32} className={className} />;
}

export function Brand() {
  return <>
    <Link href="/" className="brand" aria-label="Osalytix home"><OsalytixMark /><span className="word">Osalyt<span className="ti">i</span>x</span></Link>
    <a className="by-oisol" href="https://oisol.ai/" title="Go to the OISOL website">by OISOL</a>
  </>;
}

export function SiteShell({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`osx ${className}`}>
    <Sprite />
    <SiteEffects />
    {children}
  </div>;
}

export function SiteFooter() {
  return <footer className="site-footer">
    <div className="wrap foot">
      <a href="https://oisol.ai/" className="foot-brand" aria-label="OISOL home"><Image src="/brand/oisol-symbol.svg" alt="" width={26} height={27} unoptimized /><span>OISOL</span></a>
      <p className="foot-tag">Osalytix is an OISOL product: AI-powered analytics for business data.</p>
      <ul>
        <li><a className="foot-home" href="https://oisol.ai/">← Back to OISOL</a></li>
        <li><Link href="/login">Log in</Link></li>
        <li><Link href="/signup">Sign up</Link></li>
        <li><Link href="/privacy">Privacy</Link></li>
        <li><Link href="/terms">Terms</Link></li>
        <li><Link href="/security">Security</Link></li>
      </ul>
      <p>© {new Date().getFullYear()} Open Integrated Solutions Inc.</p>
    </div>
  </footer>;
}
