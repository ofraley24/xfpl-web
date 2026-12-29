// Charts for the Stats page, drawn at the width they are given so that text stays readable on a phone.
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { StatTeam } from "../stats";
import { Tooltip } from "../Tooltip";
import type { Pos } from "../types";
import { PosMarker } from "../ui";

export function useWidth(min = 260): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setW(Math.max(min, Math.floor(el.clientWidth)));
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, w];
}

function ticks(lo: number, hi: number, n: number) {
  const raw = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(raw)), r = raw / mag, step = (r > 5 ? 10 : r > 2 ? 5 : r > 1 ? 2 : 1) * mag;
  const out: number[] = [];
  for (let t = Math.ceil(lo / step - 1e-9) * step; t <= hi + 1e-9; t += step) out.push(Math.round(t * 1e6) / 1e6);
  return out;
}

interface Box { x0: number; x1: number; y0: number; y1: number }
/** Labels beside points, in order of importance: right, left, above or below, whichever is free of dots and other labels. */
function label<T extends { px: number; py: number; label: string }>(pts: T[], W: number, H: number, size: number, r: number) {
  const boxes: Box[] = [], out: { p: T; x: number; y: number; anchor: "start" | "end" | "middle" }[] = [];
  const dots = pts.map((p) => ({ x0: p.px - r, x1: p.px + r, y0: p.py - r, y1: p.py + r, p }));
  for (const p of pts) {
    const w = p.label.length * size * 0.56 + 2, h = size;
    const tries = [
      { x: p.px + r + 3, y: p.py + h * 0.35, anchor: "start" as const, x0: p.px + r + 3 }, { x: p.px - r - 3, y: p.py + h * 0.35, anchor: "end" as const, x0: p.px - r - 3 - w },
      { x: p.px, y: p.py - r - 4, anchor: "middle" as const, x0: p.px - w / 2 }, { x: p.px, y: p.py + r + h, anchor: "middle" as const, x0: p.px - w / 2 },
    ];
    for (const t of tries) {
      const b = { x0: t.x0, x1: t.x0 + w, y0: t.y - h * 0.85, y1: t.y + 2 };
      if (b.x0 < 0 || b.x1 > W || b.y0 < 0 || b.y1 > H) continue;
      const hit = (o: Box) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0;
      if (boxes.some(hit) || dots.some((o) => o.p !== p && hit(o))) continue;
      boxes.push(b);
      out.push({ p, x: t.x, y: t.y, anchor: t.anchor });
      break;
    }
  }
  return out;
}

export interface Pt { id: number; label: string; pos: Pos; x: number; y: number }

/** Players on two measures. `diagonal`: a line where they are equal. `whole`: y counts whole things (goals). */
export function Scatter({ pts, x, y, diagonal = false, whole = false, onPick }: { pts: Pt[]; x: string; y: string; diagonal?: boolean; whole?: boolean; onPick: (id: number) => void }) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<{ p: Pt; cx: number; cy: number } | null>(null);
  const narrow = W < 560, H = narrow ? Math.round(W * 1.15) : Math.min(560, Math.round(W * 0.6)), M = { l: 34, r: 14, t: 24, b: 38 }, R = narrow ? 4.5 : 6, size = narrow ? 11 : 12.5;
  const x1 = Math.max(...pts.map((p) => p.x), 0.01) * 1.08, y1 = Math.max(...pts.map((p) => p.y), 0.01) * 1.08;
  const sx = (t: number) => M.l + (t / x1) * (W - M.l - M.r), sy = (t: number) => H - M.b - (t / y1) * (H - M.t - M.b);
  // most important first: furthest from the origin, and from the line when there is one
  const placed = useMemo(() => pts.map((p) => ({ ...p, px: sx(p.x), py: sy(p.y), far: Math.hypot(p.x / x1, p.y / y1) + (diagonal ? 1.2 * Math.abs(p.x - p.y) / y1 : 0) }))
    .sort((a, b) => b.far - a.far), [pts, W]); // eslint-disable-line react-hooks/exhaustive-deps
  const end = Math.min(x1, y1);
  const fmt = (t: number) => (whole ? String(Math.round(t)) : t.toFixed(2));
  return (
    <div ref={ref}>
      <svg width={W} height={H} role="img" aria-label={`${y} against ${x}`} style={{ display: "block" }}>
        {ticks(0, y1, 5).map((t) => <g key={t}><line x1={M.l} x2={W - M.r} y1={sy(t)} y2={sy(t)} stroke="var(--line)" /><text x={M.l - 7} y={sy(t) + 4} textAnchor="end">{t}</text></g>)}
        {ticks(0, x1, narrow ? 4 : 8).map((t) => <text key={t} x={sx(t)} y={H - M.b + 17} textAnchor="middle">{t}</text>)}
        <text x={W - M.r} y={H - 5} textAnchor="end" style={{ fill: "var(--text)", fontSize: 12 }}>{x} →</text>
        <text x={0} y={12} style={{ fill: "var(--text)", fontSize: 12 }}>↑ {y}</text>
        {diagonal && <line x1={sx(0)} y1={sy(0)} x2={sx(end)} y2={sy(end)} stroke="var(--muted)" strokeDasharray="5 4" />}
        {placed.map((p) => (
          <PosMarker key={p.id} pos={p.pos} x={p.px} y={p.py} r={hover?.p.id === p.id ? R + 2 : R} opacity={0.75} onClick={() => onPick(p.id)}
            onMouseEnter={(e) => setHover({ p, cx: e.clientX, cy: e.clientY })} onMouseLeave={() => setHover(null)} />
        ))}
        {label(placed, W, H - M.b, size, R).map(({ p, x: lx, y: ly, anchor }) => (
          <text key={p.id} x={lx} y={ly} textAnchor={anchor} style={{ fill: "var(--text)", fontSize: size, fontWeight: 600, cursor: "pointer" }} onClick={() => onPick(p.id)}>{p.label}</text>
        ))}
      </svg>
      {hover && <Tooltip x={hover.cx} y={hover.cy}><b>{hover.p.label}</b><br />{y}: {fmt(hover.p.y)}<br />{x}: {hover.p.x.toFixed(whole ? 1 : 2)}</Tooltip>}
    </div>
  );
}

/** Every team's attack and defence rating now, with one team's path over the season. */
export function StrengthMap({ teams }: { teams: StatTeam[] }) {
  const [ref, W] = useWidth();
  const now = (t: StatTeam) => t.ratings[t.ratings.length - 1];
  const moved = (t: StatTeam) => Math.hypot(now(t).att - t.ratings[0].att, now(t).def - t.ratings[0].def);
  const ok = teams.filter((t) => t.ratings.length > 0);
  const [sel, setSel] = useState<number | null>(() => ok.reduce((a, b) => (moved(b) > moved(a) ? b : a)).id);   // the biggest mover, to show what a click does
  const narrow = W < 560, H = narrow ? Math.round(W * 1.1) : Math.min(580, Math.round(W * 0.62)), M = { l: 10, r: 10, t: 24, b: 26 }, size = narrow ? 11 : 13;
  const t = ok.find((q) => q.id === sel);   // none: just the map
  const pick = (id: number) => setSel(id === sel ? null : id);
  // the frame covers every path, so it does not jump when another team is chosen
  const all = ok.flatMap((q) => q.ratings), pad = 0.08;
  const lo = (k: "att" | "def") => Math.min(...all.map((r) => r[k])) - pad, hi = (k: "att" | "def") => Math.max(...all.map((r) => r[k])) + pad;
  const [ax0, ax1, ay0, ay1] = [lo("att"), hi("att"), lo("def"), hi("def")];
  const sx = (q: number) => M.l + ((q - ax0) / (ax1 - ax0)) * (W - M.l - M.r), sy = (q: number) => H - M.b - ((q - ay0) / (ay1 - ay0)) * (H - M.t - M.b);
  const mean = (k: "att" | "def") => ok.reduce((s, q) => s + now(q)[k], 0) / ok.length, avg = { att: mean("att"), def: mean("def") };
  const pts = ok.map((q) => ({ id: q.id, name: q.name, label: W < 860 ? q.short : q.name, px: sx(now(q).att), py: sy(now(q).def) })).sort((a, b) => Number(b.id === sel) - Number(a.id === sel));
  const change = (t: StatTeam, k: "att" | "def") => { const x = now(t)[k] - t.ratings[0][k]; return Math.abs(x) < 0.05 ? "level" : x > 0 ? "up" : "down"; };
  return (
    <div ref={ref}>
      <svg width={W} height={H} role="img" aria-label="Attack and defence strength of every team" style={{ display: "block" }}>
        <line x1={sx(avg.att)} x2={sx(avg.att)} y1={M.t} y2={H - M.b} stroke="var(--line-strong)" /><line x1={M.l} x2={W - M.r} y1={sy(avg.def)} y2={sy(avg.def)} stroke="var(--line-strong)" />
        <text x={0} y={12} style={{ fill: "var(--text)", fontSize: 12 }}>↑ Stronger defence</text>
        <text x={W} y={H - 6} textAnchor="end" style={{ fill: "var(--text)", fontSize: 12 }}>Stronger attack →</text>
        <text x={sx(avg.att) + 5} y={H - M.b - 5} style={{ fontSize: 10.5 }}>average</text>
        {t && <>
        <polyline points={t.ratings.map((r) => `${sx(r.att)},${sy(r.def)}`).join(" ")} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" opacity={0.75} />
        {t.ratings.map((r, i) => <circle key={i} cx={sx(r.att)} cy={sy(r.def)} r={i === 0 ? 4 : 2} fill={i === 0 ? "var(--bg)" : "var(--accent)"} stroke="var(--accent)" strokeWidth={1.5} />)}
        {t.ratings.length > 1 && <text x={sx(t.ratings[0].att)} y={sy(t.ratings[0].def) + 17} textAnchor="middle" style={{ fill: "var(--accent)", fontSize: 11 }}>GW{t.ratings[0].gw}</text>}
        </>}
        {pts.map((p) => (
          <g key={p.id} onClick={() => pick(p.id)} style={{ cursor: "pointer" }}>
            <title>{p.name}</title>
            <circle cx={p.px} cy={p.py} r={16} fill="transparent" />
            <circle cx={p.px} cy={p.py} r={p.id === sel ? 8 : 6.5} fill={p.id === sel ? "var(--accent)" : "var(--series-1)"} stroke="var(--bg)" strokeWidth={1.5} />
          </g>
        ))}
        {label(pts, W, H - M.b, size, 8).map(({ p, x, y, anchor }) => (
          <text key={p.id} x={x} y={y} textAnchor={anchor} onClick={() => pick(p.id)} style={{ fill: p.id === sel ? "var(--accent)" : "var(--text)", fontSize: size, fontWeight: p.id === sel ? 700 : 600, cursor: "pointer" }}>{p.label}</text>
        ))}
      </svg>
      <div className="row" style={{ gap: 10, marginTop: 8 }}>
        <select value={sel ?? ""} aria-label="Team to track" onChange={(e) => setSel(e.target.value ? Number(e.target.value) : null)}><option value="">No team</option>{[...ok].sort((a, b) => a.name.localeCompare(b.name)).map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select>
        {t && <span className="muted">Since GW{t.ratings[0].gw}: attack {change(t, "att")}, defence {change(t, "def")}.</span>}
      </div>
    </div>
  );
}
