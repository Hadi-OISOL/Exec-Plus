/* Use case: Defines the shared document shell for every ExecPlus page.
What it does: Applies global styling, metadata, and the root HTML structure. */

import type { Metadata } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import "./globals.css";

const body = localFont({
  src: "./fonts/DMSans-Variable.woff2",
  variable: "--font-sans",
  weight: "100 1000",
  display: "swap",
});

const display = localFont({
  src: "./fonts/Manrope-Variable.woff2",
  variable: "--font-display-face",
  weight: "200 800",
  display: "swap",
});

const mono = localFont({
  src: "./fonts/JetBrainsMono-Variable.woff2",
  variable: "--font-mono-face",
  weight: "100 800",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Osalytix — Ask your data, get verified answers",
  description: "Upload a spreadsheet or connect a database, ask in plain language and get answers, charts, forecasts and unusual-value checks. Every number is computed by a read-only engine and traceable to its rows.",
};

type RootLayoutProps = Readonly<{
  children: ReactNode;
}>;

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable} ${mono.variable}`} suppressHydrationWarning>
      <body><script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("execplus-appearance");document.documentElement.dataset.theme=t==="dark"||t==="light"?t:"system"}catch{}` }} />{children}</body>
    </html>
  );
}

