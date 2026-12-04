/* Use case: The oisol.ai page effects (fx.js and site.js) for the public pages.
What it does: Arms scroll reveals and headline rises, turns the header into a glass bar and fills the reading-progress line on scroll, and, for a fine pointer without reduced motion, adds the cursor spotlight grid, hero parallax, magnetic buttons and the light under the pointer inside cards; everything is removed again when the page unmounts. */

"use client";

import { useEffect, useRef } from "react";

const magnetic = ".btn, .theme-toggle";
const cards = ".feature, .aud, .step, .demo-card";

export function SiteEffects() {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const root = marker.current?.closest<HTMLElement>(".osx");
    if (!root) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pointer = matchMedia("(hover: hover) and (pointer: fine)").matches && !reduce;
    const undo: (() => void)[] = [];
    const listen = <K extends keyof WindowEventMap>(target: Window | HTMLElement, type: K, handler: (event: WindowEventMap[K]) => void) => {
      target.addEventListener(type, handler as EventListener, { passive: true });
      undo.push(() => target.removeEventListener(type, handler as EventListener));
    };

    if (!reduce) root.classList.add("fx");
    if (pointer) root.classList.add("fx-pointer");

    const header = root.querySelector(".site-header");
    const bar = root.querySelector<HTMLElement>("[data-progress]");
    const onScroll = () => {
      header?.classList.toggle("scrolled", scrollY > 8);
      const max = document.documentElement.scrollHeight - innerHeight;
      if (bar) bar.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
    };
    listen(window, "scroll", onScroll);
    onScroll();

    const reveal = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add("in"); reveal.unobserve(entry.target); }
    }), { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    root.querySelectorAll(".reveal").forEach(element => reveal.observe(element));
    undo.push(() => reveal.disconnect());

    if (pointer) {
      const grid = document.createElement("div");
      grid.className = "fx-grid";
      root.prepend(grid);
      undo.push(() => grid.remove());
      let pulled: HTMLElement | null = null;
      const release = () => { if (pulled) pulled.style.translate = ""; pulled = null; };
      listen(root, "pointermove", event => {
        root.style.setProperty("--cx", `${event.clientX}px`);
        root.style.setProperty("--cy", `${event.clientY}px`);
        const target = event.target as HTMLElement;
        const button = target.closest<HTMLElement>(magnetic);
        if (button !== pulled) release();
        if (button) {
          const box = button.getBoundingClientRect();
          button.style.translate = `${(event.clientX - box.left - box.width / 2) * 0.22}px ${(event.clientY - box.top - box.height / 2) * 0.32}px`;
          pulled = button;
        }
        const card = target.closest<HTMLElement>(cards);
        if (card) {
          const box = card.getBoundingClientRect();
          card.classList.add("fx-card");
          card.style.setProperty("--mx", `${event.clientX - box.left}px`);
          card.style.setProperty("--my", `${event.clientY - box.top}px`);
        }
        const hero = root.querySelector<HTMLElement>(".hero");
        if (hero) {
          const box = hero.getBoundingClientRect();
          const inside = target.closest(".hero") === hero;
          hero.style.setProperty("--px", inside ? ((event.clientX - box.left) / box.width - 0.5).toFixed(3) : "0");
          hero.style.setProperty("--py", inside ? ((event.clientY - box.top) / box.height - 0.5).toFixed(3) : "0");
        }
      });
      listen(root, "pointerleave", release);
      undo.push(release);
    }
    return () => { undo.forEach(step => step()); root.classList.remove("fx", "fx-pointer"); };
  }, []);
  return <span ref={marker} hidden />;
}
