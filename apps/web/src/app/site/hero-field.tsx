/* Use case: The live "data lines" field behind the landing hero, ported from the Osalytix field in oisol.ai fx.js.
What it does: Draws three drifting brand-coloured line series with soft fills over moving grid lines on a canvas, lifts them where the mouse passes, fades them under the headline, pauses off screen and draws a single still frame under reduced motion. */

"use client";

import { useEffect, useRef } from "react";

const series = [
  { color: "--a-sky", base: 0.7, amp: 0.1, f: 1.3, s: 0.18, phase: 0 },
  { color: "--a-teal", base: 0.78, amp: 0.07, f: 2.1, s: -0.12, phase: 2 },
  { color: "--a-blue", base: 0.58, amp: 0.12, f: 0.8, s: 0.09, phase: 4 },
];

export function rgba(hex: string, alpha: number): string {
  const value = parseInt(hex.replace("#", ""), 16);
  return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},${alpha})`;
}

export function HeroField() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const hero = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !hero || !ctx) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    const mouse = { x: 0, y: 0, over: false };
    const colors: Record<string, string> = {};
    let dark = true, w = 0, h = 0, running = false, visible = true, frameId = 0;

    const readColors = () => {
      const style = getComputedStyle(canvas);
      for (const item of series) colors[item.color] = style.getPropertyValue(item.color).trim() || "#2f6bff";
      dark = style.colorScheme !== "light";
    };
    const draw = (time: number) => {
      const t = time / 1000, gap = 56;
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgba(dark ? "#ffffff" : "#0b1a3d", 0.045);
      for (let x = (t * 8) % gap; x < w; x += gap) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (const item of series) {
        const points: [number, number][] = [];
        for (let x = -gap; x <= w + gap; x += gap / 2) {
          let y = h * item.base + Math.sin((x / w) * Math.PI * 2 * item.f + t * item.s * 3 + item.phase) * h * item.amp + Math.sin(x / 90 + t * 0.7 + item.phase) * 6;
          if (mouse.over) y -= 46 * Math.exp(-((x - mouse.x) ** 2) / 9000);
          points.push([x, y]);
        }
        const color = colors[item.color];
        const fill = ctx.createLinearGradient(0, h * (item.base - item.amp), 0, h);
        fill.addColorStop(0, rgba(color, dark ? 0.14 : 0.1));
        fill.addColorStop(1, rgba(color, 0));
        ctx.beginPath();
        points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.lineTo(w + gap, h); ctx.lineTo(-gap, h); ctx.closePath();
        ctx.fillStyle = fill; ctx.fill();
        ctx.beginPath();
        points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.strokeStyle = rgba(color, 0.75); ctx.lineWidth = 1.6; ctx.stroke();
        ctx.fillStyle = color;
        points.forEach(([x, y], i) => {
          if (i % 2) return;
          const near = mouse.over ? Math.exp(-((x - mouse.x) ** 2 + (y - mouse.y) ** 2) / 6000) : 0;
          ctx.globalAlpha = 0.35 + near * 0.65;
          ctx.beginPath(); ctx.arc(x, y, 2 + near * 3, 0, 7); ctx.fill();
        });
        ctx.globalAlpha = 1;
      }
      if (w > 700) {
        ctx.save();
        ctx.globalCompositeOperation = "destination-in";
        const fade = ctx.createLinearGradient(0, 0, w, 0);
        fade.addColorStop(0, "rgba(0,0,0,.18)"); fade.addColorStop(0.45, "rgba(0,0,0,.45)"); fade.addColorStop(0.7, "#000");
        ctx.fillStyle = fade; ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
    };
    const loop = (time: number) => {
      if (!visible || document.hidden) { running = false; return; }
      draw(time);
      frameId = requestAnimationFrame(loop);
    };
    const start = () => { if (!running && !reduce) { running = true; frameId = requestAnimationFrame(loop); } };
    const size = () => {
      const box = hero.getBoundingClientRect();
      w = box.width; h = box.height;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!running) draw(performance.now());
    };
    const move = (event: PointerEvent) => {
      const box = hero.getBoundingClientRect();
      mouse.x = event.clientX - box.left; mouse.y = event.clientY - box.top; mouse.over = true;
    };
    const leave = () => { mouse.over = false; };
    const onVisibility = () => { if (!document.hidden) start(); };
    const themeWatch = new MutationObserver(() => { readColors(); if (!running) draw(performance.now()); });
    const resize = new ResizeObserver(size);
    const seen = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; if (visible) start(); });
    readColors();
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    resize.observe(hero);
    seen.observe(hero);
    hero.addEventListener("pointermove", move, { passive: true });
    hero.addEventListener("pointerleave", leave);
    document.addEventListener("visibilitychange", onVisibility);
    size();
    start();
    return () => {
      cancelAnimationFrame(frameId);
      themeWatch.disconnect(); resize.disconnect(); seen.disconnect();
      hero.removeEventListener("pointermove", move);
      hero.removeEventListener("pointerleave", leave);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
  return <canvas ref={ref} className="fx-field" aria-hidden="true" />;
}
