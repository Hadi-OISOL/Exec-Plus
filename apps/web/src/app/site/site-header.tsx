/* Use case: The top navigation of every public page, as on oisol.ai/osalytix.
What it does: Shows the Osalytix brand, the Features / How it works / Security / FAQ links (a menu on phones), the light/dark switch that saves the app-wide appearance choice, and the Log in and Sign up actions; closes the phone menu on Escape or after a link is chosen. */

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useDarkTheme } from "../theme-control";
import { Brand } from "./chrome";
import { Icon } from "./icons";

const links = [["Features", "/#features"], ["How it works", "/#how"], ["Security", "/#security"], ["FAQ", "/#faq"]] as const;

function chooseTheme(dark: boolean) {
  const next = dark ? "dark" : "light";
  document.documentElement.dataset.theme = next;
  window.dispatchEvent(new Event("execplus-theme"));
  try { localStorage.setItem("execplus-appearance", next); } catch { return; }
}

export function SiteHeader() {
  const dark = useDarkTheme();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, []);
  return <>
    <a className="skip" href="#main">Skip to content</a>
    <div className="progress" aria-hidden="true"><span data-progress /></div>
    <header className="site-header" id="top">
      <nav className={`wrap nav ${open ? "open" : ""}`} aria-label="Main">
        <Brand />
        <ul className="links" id="site-links" onClick={event => { if ((event.target as HTMLElement).closest("a")) setOpen(false); }}>
          {links.map(([label, href]) => <li key={href}><Link className="nl" href={href}>{label}</Link></li>)}
          <li className="nl-mobile"><Link className="nl" href="/login">Log in</Link></li>
          <li className="nl-mobile"><a className="nl" href="https://oisol.ai/">OISOL home</a></li>
        </ul>
        <div className="nav-right">
          <button type="button" className="theme-toggle" role="switch" aria-checked={dark} aria-label="Dark mode" onClick={() => chooseTheme(!dark)}>
            <Icon name="sun" size={14} className="t-sun" />
            <span className="knob"><Icon name="moon" size={12} /></span>
          </button>
          <Link href="/login" className="btn btn-outline btn-sm">Log in</Link>
          <Link href="/signup" className="btn btn-primary btn-sm">Sign up</Link>
          <button type="button" className="menu-btn" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="site-links" onClick={() => setOpen(value => !value)}><span /><span /><span /></button>
        </div>
      </nav>
    </header>
  </>;
}
