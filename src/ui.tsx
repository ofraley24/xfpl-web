import { Tooltip } from "./Tooltip";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { fmt, useApp } from "./data";
import type { Player, Pos } from "./types";

/** Table shading: one green, from clear (t = 0) to full strength (t = 1), with the ink switched where the fill is strong. */
/** "GW9–10", "GW9, GW11" or "GW9–10, GW12": consecutive gameweeks collapsed into ranges. */
export function gwList(rounds: number[]): string {
  const r = [...new Set(rounds)].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < r.length; ) {
    let j = i;
    while (j + 1 < r.length && r[j + 1] === r[j] + 1) j++;
    out.push(j > i ? `GW${r[i]}–${r[j]}` : `GW${r[i]}`);
    i = j + 1;
  }
  return out.join(", ");
}

export function tint(t: number): React.CSSProperties {
  const c = Math.max(0, Math.min(1, t));
  return { background: `color-mix(in srgb, var(--heat) ${Math.round(c * 100)}%, transparent)`, color: c > 0.6 ? "var(--heat-ink)" : undefined };
}
/** Shading for an xP value on a lo..hi scale. */
export const heat = (x: number, hi: number, lo = 2) => tint((x - lo) / (hi - lo));

/** Position marker: colour plus a shape, so position never depends on colour alone. */
export function PosMarker({ pos, x, y, r, opacity = 0.7, ...rest }: { pos: Pos; x: number; y: number; r: number; opacity?: number } & React.SVGProps<SVGPathElement>) {
  const c = `var(--pos-${pos})`;
  const d = pos === "DEF" ? `M ${x} ${y} m ${-r} 0 a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0`
    : pos === "MID" ? `M ${x - r * 0.88} ${y - r * 0.88} h ${1.76 * r} v ${1.76 * r} h ${-1.76 * r} z`
    : pos === "FWD" ? `M ${x} ${y - r * 1.15} L ${x + r * 1.05} ${y + r * 0.75} L ${x - r * 1.05} ${y + r * 0.75} z`
    : `M ${x} ${y - r * 1.15} L ${x + r * 1.05} ${y} L ${x} ${y + r * 1.15} L ${x - r * 1.05} ${y} z`;
  return <path d={d} fill={c} fillOpacity={opacity} stroke={c} strokeWidth={1.2} className="dot" {...rest} />;
}
export const POS_SHAPE: Record<Pos, string> = { GKP: "◆", DEF: "●", MID: "■", FWD: "▲" };

export const PosChip = ({ pos }: { pos: Pos }) => <span className={`chip pos pos-${pos}`}>{pos}</span>;

const STATUS: Record<string, string> = { d: "doubtful", i: "injured", s: "suspended", n: "unavailable", u: "left" };
export function StatusChip({ p }: { p: Player }) {
  if (p.status === "a") return null;
  const label = STATUS[p.status] ?? p.status;
  return (
    <span className={`chip status-${p.status}`} title={p.news || label}>
      {p.chance_next != null ? `${p.chance_next}%` : label}
    </span>
  );
}

export function RangePicker() {
  const { d, from, to, setRange } = useApp();
  const [anchor, setAnchor] = useState<number | null>(null);
  return (
    <div className="range" title="Click a start and an end gameweek">
      <span className="muted">GW</span>
      {d.gws.map((g) => (
        <button
          key={g}
          className={`gwpill ${g >= from && g <= to ? "in" : ""}`}
          onClick={() => {
            if (anchor === null) {
              setAnchor(g);
              setRange(g, g);
            } else {
              setRange(Math.min(anchor, g), Math.max(anchor, g));
              setAnchor(null);
            }
          }}
        >
          {g}
        </button>
      ))}
      <button className="btn small" onClick={() => { setRange(d.gws[0], d.gws[d.gws.length - 1]); setAnchor(null); }}>
        all
      </button>
    </div>
  );
}

export function PlayerName({ p }: { p: Player }) {
  const { openPlayer } = useApp();
  return (
    <span className="pname" onClick={() => openPlayer(p.id)}>
      {p.name}
    </span>
  );
}

export function TeamShort({ id }: { id: number }) {
  const { d } = useApp();
  return <span className="muted">{d.teams.get(id)?.short ?? "?"}</span>;
}

/** Search box returning a player id. */
export function PlayerSearch({ onPick, filter, placeholder = "Search player…" }:
  { onPick: (p: Player) => void; filter?: (p: Player) => boolean; placeholder?: string }) {
  const { d } = useApp();
  const [q, setQ] = useState("");
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    return d.players
      .filter((p) => (!filter || filter(p)) && (p.name.toLowerCase().includes(s) || p.full_name.toLowerCase().includes(s)
        || (d.teams.get(p.team)?.short.toLowerCase() === s)))
      .slice(0, 12);
  }, [q, d, filter]);
  return (
    <div style={{ position: "relative" }}>
      <input type="text" value={q} placeholder={placeholder} onChange={(e) => setQ(e.target.value)} style={{ width: 230 }} />
      {hits.length > 0 && (
        <div className="panel" style={{ background: "var(--bg)", position: "absolute", zIndex: 30, top: 36, left: 0, width: 230, boxSizing: "border-box", padding: 4, boxShadow: "var(--shadow)" }}>
          {hits.map((p) => (
            <div key={p.id} className="row" style={{ padding: "4px 6px", cursor: "pointer", gap: 6 }}
              onClick={() => { onPick(p); setQ(""); }}>
              <PosChip pos={p.pos} /> <b>{p.name}</b> <TeamShort id={p.team} />
              <span className="spacer" /> <span className="num muted">£{fmt(p.price)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Interactive bar histogram of a points distribution: hover a bar for P(exactly x) and P(at least x).
 *  `scale`: the probability drawn at full height, so that several charts can share one scale.
 *  `mark`: the points scored, marked above their bar; null leaves room for the mark without one. */
export function PmfBars({ pmf, width = 220, height = 60, maxPts = 20, scale, mark }: { pmf: { lo: number; p: number[] }; width?: number; height?: number; maxPts?: number; scale?: number; mark?: number | null }) {
  const [hover, setHover] = useState<{ i: number; cx: number; cy: number } | null>(null);
  const lo = Math.min(0, pmf.lo);
  const vals: number[] = [];
  for (let x = lo; x <= maxPts; x++) {
    const i = x - pmf.lo;
    vals.push(i >= 0 && i < pmf.p.length ? pmf.p[i] : 0);
  }
  // fold the tail into the last bar
  const tail = pmf.p.slice(Math.max(0, maxPts + 1 - pmf.lo)).reduce((s, p) => s + p, 0);
  vals[vals.length - 1] += tail;
  const atLeast = vals.map((_, i) => vals.slice(i).reduce((s, v) => s + v, 0));
  const top = Math.max(scale ?? 0, ...vals, 1e-9);
  const w = width / vals.length;
  const last = vals.length - 1;
  const head = mark === undefined ? 0 : 24, at = mark == null ? null : (Math.min(maxPts, Math.max(lo, mark)) - lo) * w + w / 2;
  const pc = (v: number) => (v >= 0.0995 ? `${(100 * v).toFixed(0)}%` : v >= 0.001 ? `${(100 * v).toFixed(1)}%` : "<0.1%");
  const ticks = [0, 2, 5, ...Array.from({ length: Math.floor(maxPts / 5) }, (_, k) => 5 * (k + 2))].filter((x) => x >= lo && x <= maxPts);
  return (
    <span style={{ display: "inline-block", position: "relative" }}>
      <svg width={width} height={height + 14 + head} viewBox={`0 ${-head} ${width} ${height + 14 + head}`} role="img" aria-label={mark == null ? "points distribution" : `points distribution, ${mark} points scored`} onMouseLeave={() => setHover(null)}>
        {vals.map((v, i) => {
          const x = lo + i;
          const h = (v / top) * height;
          const col = x >= 10 ? "var(--pmf-2)" : x >= 5 ? "var(--pmf-1)" : "var(--pmf-0)";
          const dim = hover !== null && hover.i !== i;
          return (
            <g key={i} onMouseMove={(e) => setHover({ i, cx: e.clientX, cy: e.clientY })}>
              <rect x={i * w} y={0} width={w} height={height} fill="transparent" />
              <rect x={i * w + 0.5} y={height - h} width={Math.max(1, w - 1)} height={Math.max(h, v > 0 ? 1 : 0)} fill={col} rx={1}
                opacity={dim ? 0.45 : 1} />
            </g>
          );
        })}
        {hover && <line x1={hover.i * w + w / 2} x2={hover.i * w + w / 2} y1={0} y2={height} stroke="var(--text)" strokeWidth={0.75} strokeDasharray="2 2" opacity={0.5} pointerEvents="none" />}
        {at != null && (
          <g pointerEvents="none">
            <line x1={at} x2={at} y1={-6} y2={height} stroke="var(--text)" strokeWidth={2} />
            <text x={at} y={-11} textAnchor="middle" style={{ fill: "var(--text)", fontWeight: 700, fontSize: 14 }}>{mark}</text>
          </g>
        )}
        {ticks.map((x) => <text key={x} x={(x - lo) * w + w / 2} y={height + 12} textAnchor="middle">{x}</text>)}
      </svg>
      {hover && (
        <Tooltip x={hover.cx} y={hover.cy}>
          <b>{lo + hover.i}{hover.i === last ? "+" : ""} pts</b>: {pc(vals[hover.i])}
          {hover.i > 0 && hover.i < last && <><br /><span className="muted">{lo + hover.i} or more: {pc(atLeast[hover.i])}</span></>}
        </Tooltip>
      )}
    </span>
  );
}

/** Greedy label placement: keep a label only if its box does not overlap one already placed (priority order). */
export function placeLabels<T>(items: T[], pos: (t: T) => { x: number; y: number; text: string }, W: number) {
  const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const out: { item: T; x: number; y: number; anchor: "start" | "end" }[] = [];
  for (const it of items) {
    const p = pos(it);
    const w = p.text.length * 6.4 + 4;
    const right = p.x + 7 + w < W - 8;
    const x0 = right ? p.x + 6 : p.x - 8 - w, x1 = x0 + w, y0 = p.y - 20, y1 = p.y - 6;
    if (boxes.some((b) => x0 < b.x1 && x1 > b.x0 && y0 < b.y1 && y1 > b.y0)) continue;
    boxes.push({ x0, x1, y0, y1 });
    out.push({ item: it, x: right ? p.x + 6 : p.x - 8, y: p.y - 8, anchor: right ? "start" : "end" });
  }
  return out;
}

/** Caveats and reading conventions, printed as numbered notes at the foot of a page so the numbers come first. */
export function Notes({ children }: { children: ReactNode }) {
  return <aside className="notes" id="page-notes"><div className="notes-h">Notes</div><ol>{children}</ol></aside>;
}
/** A small superscript reference to the page's notes; scrolls there (hash links would change the route). */
export function NoteRef({ n, label }: { n: number; label?: string }) {
  return (
    <button type="button" className="noteref" title="See the notes at the foot of the page"
      onClick={() => document.getElementById("page-notes")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
      {label ? <>{label} </> : null}<sup>{n}</sup>
    </button>
  );
}

/** The Understat stand-in, as a page note (it used to sit in the sidebar on every page). */
export function StandinNote() {
  const { d } = useApp();
  const s = d.fc.understat_standin;
  if (!s) return null;
  return <li>Understat is offline: shot and xG inputs for {gwList(s.rounds)} come from Opta data (FPL-Core-Insights), rescaled to Understat's level.</li>;
}

// ---- tabs within a page. Each has its own address (#id), so it can be linked to.
/** The open tab: the address's #id if it names one, else `initial`. */
export function useTab<T extends string>(ids: readonly T[], initial: () => T): [T, (t: T) => void] {
  const fromHash = () => ids.find((x) => x === window.location.hash.slice(1));
  const [tab, setTab] = useState<T>(() => fromHash() ?? initial());
  useEffect(() => {
    const on = () => { const t = fromHash(); if (t) setTab(t); };
    const evs = ["popstate", "hashchange"];
    evs.forEach((e) => window.addEventListener(e, on));
    return () => evs.forEach((e) => window.removeEventListener(e, on));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const open = useCallback((t: T) => { window.history.replaceState(null, "", `#${t}`); setTab(t); }, []);
  return [tab, open];
}

/** The tab bar stays in view while the page scrolls. Arrow keys move between tabs. */
export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: readonly { id: T; label: ReactNode; href?: string }[]; value: T; onChange: (t: T) => void; label: string }) {
  const bar = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  // a tab opened from further down the page starts at its top, just under the bar
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return; }
    const panel = document.getElementById(`tab-panel-${value}`);
    if (!bar.current || !panel) return;
    const over = panel.getBoundingClientRect().top - bar.current.getBoundingClientRect().bottom;
    if (over < 0) window.scrollBy(0, over - 14);
  }, [value]);
  const key = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = tabs[(tabs.findIndex((t) => t.id === value) + step + tabs.length) % tabs.length].id;
    onChange(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  return (
    <div className="tabs" role="tablist" aria-label={label} ref={bar} onKeyDown={key}>
      {tabs.map((t) => t.href ? (
        // a tab with a page of its own is a real link, so it can be crawled and opened in a new tab
        <a key={t.id} id={`tab-${t.id}`} role="tab" href={t.href} aria-selected={t.id === value} aria-controls={`tab-panel-${t.id}`} tabIndex={t.id === value ? 0 : -1}
          className={t.id === value ? "on" : ""} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); onChange(t.id); }}>{t.label}</a>
      ) : (
        <button key={t.id} id={`tab-${t.id}`} role="tab" aria-selected={t.id === value} aria-controls={`tab-panel-${t.id}`} tabIndex={t.id === value ? 0 : -1}
          className={t.id === value ? "on" : ""} onClick={() => onChange(t.id)}>{t.label}</button>
      ))}
    </div>
  );
}

export function TabPanel({ id, children }: { id: string; children: ReactNode }) {
  return <div className="grid" role="tabpanel" id={`tab-panel-${id}`} aria-labelledby={`tab-${id}`}>{children}</div>;
}

/** A small link to a page of the FPL website. */
export function FplLink({ href, title }: { href: string; title: string }) {
  return (
    <a className="fpl-link" href={href} target="_blank" rel="noopener noreferrer" title={title} aria-label={title}>
      <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="M6.5 3H3v10h10V9.5M9.5 2.5h4v4M13.3 2.7 7.5 8.5" />
      </svg>
    </a>
  );
}
