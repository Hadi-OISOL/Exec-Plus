/* Use case: The interactive agent-window demo on the landing page, ported from oisol.ai osalytix-demo.js.
What it does: Lets a visitor pick one of three labelled sample datasets and one of its example questions; the window counts up the KPI cards, draws the finding charts, types the question and reveals the sample answer with its evidence and chart, replaying once when it first scrolls into view; all motion is skipped under reduced motion. */

"use client";

import { useEffect, useRef, useState } from "react";
import type { Chart, Kpi } from "./demo-data";
import { DATASETS, formatKpi, formatValue } from "./demo-data";

const W = 520, H = 210;

function ChartSvg({ chart }: { chart: Chart }) {
  if (chart.type === "hbar") {
    const max = Math.max(...chart.data.map(([, value]) => value)) || 1, rowH = H / chart.data.length;
    return <svg viewBox={`0 0 ${W} ${H}`} className="ch" role="img" aria-label="Bar chart">
      {chart.data.map(([label, value], i) => {
        const y = i * rowH + rowH * 0.2, width = ((W - 200) * value) / max;
        return <g key={label}>
          <text x="0" y={y + rowH * 0.42} className="lb">{label}</text>
          <rect x="110" y={y} width={W - 200} height={rowH * 0.5} rx="6" className="track" />
          <rect x="110" y={y} width={Math.max(width, 4)} height={rowH * 0.5} rx="6" className={`bar${i ? "" : " top"}`} style={{ "--d": `${i * 70}ms` } as React.CSSProperties} />
          <text x={W} y={y + rowH * 0.42} className="val" textAnchor="end">{formatValue(value, chart)}</text>
        </g>;
      })}
    </svg>;
  }
  if (chart.type === "col") {
    const values = chart.data.map(([, value]) => value), max = Math.max(...values, 0), min = Math.min(...values, 0), span = max - min || 1;
    const top = 24, bottom = H - 30, zero = top + ((bottom - top) * max) / span, cw = W / chart.data.length;
    return <svg viewBox={`0 0 ${W} ${H}`} className="ch" role="img" aria-label="Column chart">
      <line x1="0" x2={W} y1={zero} y2={zero} className="axis" />
      {chart.data.map(([label, value], i) => {
        const height = ((bottom - top) * Math.abs(value)) / span, x = i * cw + cw * 0.22, y = value >= 0 ? zero - height : zero;
        return <g key={label}>
          <rect x={x} y={y} width={cw * 0.56} height={Math.max(height, 2)} rx="6" className={`bar${value < 0 ? " neg" : ""}${i === values.indexOf(max) ? " top" : ""}`} style={{ "--d": `${i * 70}ms`, transformOrigin: `center ${zero}px` } as React.CSSProperties} />
          <text x={x + cw * 0.28} y={value >= 0 ? y - 7 : y + height + 15} className="val" textAnchor="middle">{formatValue(value, chart)}</text>
          <text x={x + cw * 0.28} y={H - 6} className="lb" textAnchor="middle">{label}</text>
        </g>;
      })}
    </svg>;
  }
  const values = chart.data, max = Math.max(...values), min = Math.min(...values), pad = (max - min) * 0.15 || 1;
  const lo = min - pad, hi = max + pad, top = 16, bottom = H - 30, step = W / (values.length - 1);
  const points = values.map((value, i) => [i * step, bottom - ((value - lo) / (hi - lo)) * (bottom - top)]);
  const path = points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const peak = values.indexOf(max);
  return <svg viewBox={`0 0 ${W} ${H}`} className="ch" role="img" aria-label="Line chart">
    {[0, 1, 2, 3].map(g => <line key={g} x1="0" x2={W} y1={top + (g * (bottom - top)) / 3} y2={top + (g * (bottom - top)) / 3} className="grid" />)}
    <path d={`${path} L${W} ${bottom} L0 ${bottom} Z`} className="area" />
    <path d={path} className="line" pathLength={1} />
    {points.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === peak ? 5 : 2.5} className={i === peak ? "pk" : "pt"} />)}
    <text x={Math.min(Math.max(points[peak][0], 30), W - 30)} y={points[peak][1] - 12} className="val" textAnchor="middle">{formatValue(max, chart)}</text>
    {chart.labels.map((label, i) => (i % 2 ? null : <text key={label} x={Math.min(Math.max(i * step, 12), W - 12)} y={H - 6} className="lb" textAnchor="middle">{label}</text>))}
  </svg>;
}

function KpiCard({ kpi, run }: { kpi: Kpi; run: number }) {
  const [label, value, prefix, suffix, delta, direction] = kpi;
  const decimals = (String(value).split(".")[1] ?? "").length;
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !run || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const start = performance.now();
    let frame = 0;
    const step = (time: number) => {
      const progress = Math.min((time - start) / 1100, 1);
      element.textContent = formatKpi(value * (1 - Math.pow(1 - progress, 3)), prefix, suffix, decimals);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); element.textContent = formatKpi(value, prefix, suffix, decimals); };
  }, [run, value, prefix, suffix, decimals]);
  return <div className="kpi"><small>{label}</small><b ref={ref}>{formatKpi(value, prefix, suffix, decimals)}</b><span className={direction}>{delta}</span></div>;
}

export function Demo() {
  const [setIndex, setSetIndex] = useState(0);
  const [question, setQuestion] = useState(0);
  const [run, setRun] = useState(0);
  const [drawRun, setDrawRun] = useState(0);
  const [typed, setTyped] = useState(DATASETS[0].queries[0].q);
  const [thinking, setThinking] = useState(false);
  const [answered, setAnswered] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const data = DATASETS[setIndex];
  const item = data.queries[question];

  useEffect(() => {
    const element = box.current;
    if (!element || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const seen = new IntersectionObserver(entries => { if (entries[0].isIntersecting) { seen.disconnect(); setRun(value => value + 1); setDrawRun(value => value + 1); } }, { threshold: 0.25 });
    seen.observe(element);
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    if (!run) return;
    const text = DATASETS[setIndex].queries[question].q;
    let cancelled = false;
    const timers: number[] = [];
    const wait = (ms: number) => new Promise<void>(resolve => { timers.push(window.setTimeout(resolve, ms)); });
    (async () => {
      setAnswered(false); setThinking(false); setTyped("");
      for (let n = 1; n <= text.length; n++) {
        await wait(14 + Math.random() * 22);
        if (cancelled) return;
        setTyped(text.slice(0, n));
      }
      setThinking(true);
      await wait(650);
      if (cancelled) return;
      setThinking(false); setAnswered(true);
    })();
    return () => { cancelled = true; timers.forEach(clearTimeout); };
  }, [run, setIndex, question]);

  const reduce = () => typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const choose = (nextSet: number, nextQuestion: number) => {
    setSetIndex(nextSet); setQuestion(nextQuestion);
    if (reduce()) { setTyped(DATASETS[nextSet].queries[nextQuestion].q); setAnswered(true); return; }
    setRun(value => value + 1);
    if (nextSet !== setIndex) setDrawRun(value => value + 1);
  };

  return <div ref={box} className={`demo${drawRun ? " drawn" : ""}`} aria-label="Interactive Osalytix demo with sample data" role="group">
    <div className="demo-bar"><i /><i /><i /><span className="demo-file">osalytix · {data.file}</span><span className="sample-tag">SAMPLE DATA</span></div>
    <div className="demo-body">
      <aside className="demo-side">
        <div className="demo-label">Datasets</div>
        <div className="demo-sets">
          {DATASETS.map((set, i) => <button key={set.id} type="button" className="ds" aria-pressed={i === setIndex} onClick={() => choose(i, 0)}><b>{set.name}</b><small>{set.file}</small></button>)}
        </div>
        <div className="demo-label">Data quality</div>
        <p className="demo-quality">{data.quality}</p>
        <p className="demo-rows">{data.rows}</p>
      </aside>
      <div className="demo-main" key={`${setIndex}-${drawRun}`}>
        <div className="demo-label">Analyst overview</div>
        <div className="demo-h">What stands out in {data.name.toLowerCase()}</div>
        <div className="demo-kpis">{data.kpis.map(kpi => <KpiCard key={kpi[0]} kpi={kpi} run={drawRun} />)}</div>
        <div className="demo-findings">
          {data.findings.map(finding => <article key={finding.title} className="demo-card">
            <div className="dc-head"><h4>{finding.title}</h4><span className="ok">✓ Double-checked</span></div>
            <p>{finding.text}</p>
            <ChartSvg chart={finding.chart} />
          </article>)}
        </div>
        <div className={`demo-ask${thinking ? " thinking" : ""}`}>
          <div className="demo-label">Ask a question</div>
          <div className="demo-chips">
            {data.queries.map((query, i) => <button key={query.q} type="button" className="chip" aria-pressed={i === question} onClick={() => choose(setIndex, i)}>{query.q}</button>)}
          </div>
          <div className="demo-input"><span className="demo-spark" aria-hidden="true">✦</span><span className="demo-typed">{typed}</span></div>
          <div className={`demo-answer${answered ? " show" : ""}`} aria-live="polite">
            {answered && <>
              <div className="ans-text"><span className="ok">✓ Double-checked</span><p>{item.a}</p><ul>{item.ev.map(line => <li key={line}>{line}</li>)}</ul></div>
              <div className="ans-chart"><ChartSvg chart={item.chart} /></div>
            </>}
          </div>
        </div>
      </div>
    </div>
  </div>;
}
