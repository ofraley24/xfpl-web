// Stats › Figures: report-style figures, each showing the players that lead on what it plots (plus the user's squad). Each figure states its
// method and its uncertainty: forecast distributions, value against price, goals and assists against expectation with Poisson
// limits, shot volume against quality, per-match rates with Wilson intervals, and a heat map of the last six matches.
import { useMemo, useState, type ReactNode } from "react";
import { fixtureKey, fmt, pct, POSITIONS, useApp, XP_LABEL } from "../data";
import { atLeast, quantile, sumAll } from "../prob";
import type { StatPlayer, StatsDoc, Window } from "../stats";
import { trend } from "../strategy";
import { Tooltip } from "../Tooltip";
import type { Player, Pmf, Pos } from "../types";
import { placeLabels, POS_SHAPE, PosMarker, RangePicker } from "../ui";

/** How many players each figure shows, besides the user's own squad. */
export const TOP_N = 25;

/** The n players with the highest score (null or <= 0 left out), plus any of the user's squad with a score. */
export function pickTop<T extends { id: number }>(xs: T[], score: (x: T) => number | null, n: number, mine: Set<number>): T[] {
  const ok = xs.map((x) => ({ x, v: score(x) })).filter((r): r is { x: T; v: number } => r.v !== null && r.v > 0).sort((a, b) => b.v - a.v);
  const top = ok.slice(0, n).map((r) => r.x);
  const ids = new Set(top.map((x) => x.id));
  return [...top, ...ok.filter((r) => mine.has(r.x.id) && !ids.has(r.x.id)).map((r) => r.x)];
}

/** A player's label in a figure: a star marks the user's own squad. */
function useLabel() {
  const { squad } = useApp();
  const mine = useMemo(() => new Set(squad), [squad]);
  return (p: { id: number; name: string }) => (mine.has(p.id) ? `${p.name} ★` : p.name);
}

function ticks(lo: number, hi: number, n = 6) {
  const raw = (hi - lo) / Math.max(1, n), mag = 10 ** Math.floor(Math.log10(raw || 1)), r = raw / mag;
  const step = (r >= 5 ? 10 : r >= 2 ? 5 : r >= 1 ? 2 : 1) * mag;
  const out: number[] = [];
  for (let t = Math.ceil(lo / step - 1e-9) * step; t <= hi + 1e-9; t += step) out.push(Math.abs(t) < 1e-9 ? 0 : t);
  return out;
}
const tk = (t: number) => (Math.abs(t) >= 10 || Number.isInteger(t) ? t.toFixed(0) : Math.abs(t) >= 1 ? t.toFixed(1) : t.toFixed(2));
const signed = (x: number, dp = 1) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(dp)}`;

/** Spiegelhalter's continuous Poisson quantile (Stat Med 2005): r - (F(r) - p) / (F(r) - F(r - 1)). */
export function qcont(lam: number, p: number) {
  let r = 0, pr = Math.exp(-lam), F = pr, Fprev = 0;
  while (F < p && r < 400) { r++; pr *= lam / r; Fprev = F; F += pr; }
  return r - (F - p) / Math.max(F - Fprev, 1e-12);
}
/** Wilson score interval for k successes in n trials (95%). */
function wilson(k: number, n: number, z = 1.96) {
  if (n <= 0) return [0, 1] as const;
  const p = k / n, den = 1 + (z * z) / n, c = (p + (z * z) / (2 * n)) / den, h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
  return [Math.max(0, c - h), Math.min(1, c + h)] as const;
}

function Fig({ n, title, controls, caption, children }: { n: number; title: string; controls?: ReactNode; caption: ReactNode; children: ReactNode }) {
  return (
    <figure className="fig panel" style={{ margin: 0 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <h3 style={{ margin: 0 }}><span className="muted" style={{ fontWeight: 500 }}>Figure {n}.</span> {title}</h3>
        {controls}
      </div>
      <div style={{ overflowX: "auto", marginTop: 8 }}>{children}</div>
      <figcaption><b>Figure {n}.</b> {caption}</figcaption>
    </figure>
  );
}
const AxisLabel = ({ x, y, text, rotate = false }: { x: number; y: number; text: string; rotate?: boolean }) =>
  <text x={x} y={y} textAnchor="middle" transform={rotate ? `rotate(-90 ${x} ${y})` : undefined} style={{ fontSize: 12, fill: "var(--text)" }}>{text}</text>;
const PosLegend = ({ pos, extra }: { pos: Pos[]; extra?: ReactNode }) => (
  <div className="legend">{POSITIONS.filter((p) => pos.includes(p)).map((p) => <span key={p}><span style={{ color: `var(--pos-${p})` }}>{POS_SHAPE[p]}</span> {p}</span>)}{extra}</div>
);

type Tip = { x: number; y: number; body: ReactNode } | null;

// ---------------------------------------------------------------- the page
export default function Figures({ doc, w }: { doc: StatsDoc; w: Window }) {
  const { d, from, to, excluded, squad } = useApp();
  const [tip, setTip] = useState<Tip>(null);
  const mine = useMemo(() => new Set(squad), [squad]);
  const all = doc.players;
  // forecasts: the players with the most expected points over the chosen gameweeks
  const winXp = (p: Player) => p.fixtures.filter((f) => f.gw >= from && f.gw <= to && !excluded.has(fixtureKey(p.id, f.fixture))).reduce((s, f) => s + f.xp, 0);
  const fcTop = useMemo(() => pickTop(d.players, winXp, TOP_N, mine).map((p) => p.id), [d, from, to, excluded, mine]); // eslint-disable-line
  const valTop = useMemo(() => pickTop(d.players, winXp, 40, mine).map((p) => p.id), [d, from, to, excluded, mine]); // eslint-disable-line
  // history: the players with the most of what each figure measures
  const outfield = useMemo(() => all.filter((p) => p.pos !== "GKP"), [all]);
  const spExp = useMemo(() => pickTop(outfield, (p) => (p.s[w].npxg ?? 0) + (p.s[w].fxa ?? 0), TOP_N, mine), [outfield, w, mine]);
  const spShot = useMemo(() => pickTop(outfield, (p) => p.s[w].shots ?? 0, 30, mine), [outfield, w, mine]);
  const spForm = useMemo(() => pickTop(all, (p) => (p.recent ? p.recent.slice(0, 6).reduce((s, m) => s + m.pts, 0) : null), TOP_N, mine), [all, mine]);
  const wl = w === "season" ? `season to GW${doc.through_gw}` : `GW${doc.windows.last4[0]}–${doc.through_gw}`;
  return (
    <>
      <div className="panel">
        <p className="sub" style={{ margin: 0, fontSize: 13 }}>
          Each figure shows the players who lead on what it plots (about {TOP_N}), so the selection changes with the figure, the gameweeks
          and the time window; your squad is always included and marked ★. Reference lines and limits are fitted on the whole league.
          Figures 1–2 are forecasts for the chosen gameweeks; 3–6 are what has happened ({wl}).
        </p>
      </div>
      <ForecastForest setTip={setTip} top={fcTop} n={1} />
      <ValueFig setTip={setTip} top={valTop} n={2} />
      <Expectation sp={spExp} w={w} wl={wl} setTip={setTip} n={3} />
      <ShotProfile sp={spShot} w={w} wl={wl} all={all} setTip={setTip} n={4} />
      <Rates w={w} wl={wl} all={all} mine={mine} setTip={setTip} n={5} />
      <FormHeat sp={spForm} doc={doc} setTip={setTip} n={6} />
      {tip && <Tooltip x={tip.x} y={tip.y}>{tip.body}</Tooltip>}
    </>
  );
}
type FigProps = { setTip: (t: Tip) => void; n: number };

// ---------------------------------------------------------------- 1. forecast distributions (forest plot)
interface FRow { p: Player; pm: Pmf; xp: number; q: number[]; haul: number }
function useForecastRows(top: number[]) {
  const { d, from, to, excluded } = useApp();
  return useMemo(() => {
    const out: FRow[] = [];
    for (const id of top) {
      const p = d.byId.get(id);
      if (!p) continue;
      const fx = p.fixtures.filter((f) => f.gw >= from && f.gw <= to && !excluded.has(fixtureKey(p.id, f.fixture)) && f.pmf);
      if (!fx.length) continue;
      const pm = sumAll(fx.map((f) => f.pmf!));
      out.push({ p, pm, xp: fx.reduce((s, f) => s + f.xp, 0), q: [0.1, 0.25, 0.5, 0.75, 0.9].map((x) => quantile(pm, x)), haul: 1 - fx.reduce((s, f) => s * (1 - atLeast(f.pmf!, 10)), 1) });
    }
    return out;
  }, [d, from, to, excluded, top]);
}

function ForecastForest({ top, setTip, n }: FigProps & { top: number[] }) {
  const label = useLabel();
  const { from, to, mode, d } = useApp();
  const rows = [...useForecastRows(top)].sort((a, b) => b.xp - a.xp);
  const span = from === to ? `GW${from}` : `GW${from}–${to}`;
  if (!rows.length) return null;
  const RH = 22, L = 170, R = 190, W = 900, T = 26, B = 40, H = T + rows.length * RH + B;
  const x0 = Math.min(0, ...rows.map((r) => r.q[0])), x1 = Math.max(...rows.map((r) => r.q[4])) * 1.05;
  const sx = (v: number) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
  const yy = (i: number) => T + i * RH + RH / 2;
  const cols = [{ k: "xP", x: W - R + 40 }, { k: "P(10+)", x: W - R + 105 }, { k: "owned", x: W - R + 170 }];
  return (
    <Fig n={n} title={`Forecast points distributions, ${span}`} controls={<RangePicker />}
      caption={<>Each row is a player's forecast distribution of FPL points over {span} ({XP_LABEL[mode]}), from the model's full
        probability mass function, with doubles summed. The thin line runs from the 10th to the 90th percentile, the box from the 25th to the
        75th; the tick is the median and the marker the mean (xP). Sorted by xP. A long right whisker with a low median is a haul-dependent
        pick; a tight box is a steady one. P(10+) is the chance of at least one 10+ score in a single match in the window.</>}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", minWidth: 640, height: "auto" }} role="img" aria-label="forecast points distributions">
        {rows.map((_, i) => i % 2 === 0 && <rect key={`b${i}`} x={0} y={T + i * RH} width={W} height={RH} fill="var(--panel-2)" opacity={0.5} />)}
        {ticks(x0, x1).map((t) => <g key={t}><line x1={sx(t)} x2={sx(t)} y1={T} y2={H - B} stroke="var(--line)" /><text x={sx(t)} y={H - B + 14} textAnchor="middle">{tk(t)}</text></g>)}
        <AxisLabel x={(L + W - R) / 2} y={H - 6} text={`FPL points, ${span}`} />
        {cols.map((c) => <text key={c.k} x={c.x} y={T - 8} textAnchor="end" style={{ fontWeight: 650 }}>{c.k}</text>)}
        {rows.map((r, i) => {
          const c = `var(--pos-${r.p.pos})`, y = yy(i);
          return (
            <g key={r.p.id} onMouseEnter={(e) => setTip({ x: e.clientX, y: e.clientY, body: <><b>{r.p.name}</b> · {d.teams.get(r.p.team)?.short}<br />xP {fmt(r.xp, 2)} · median {r.q[2]}<br />50%: {r.q[1]}–{r.q[3]} · 80%: {r.q[0]}–{r.q[4]} pts</> })} onMouseLeave={() => setTip(null)}>
              <text x={L - 10} y={y + 4} textAnchor="end" style={{ fill: "var(--text)", fontSize: 12 }}>{label(r.p)} <tspan style={{ fill: "var(--muted)", fontSize: 10.5 }}>{d.teams.get(r.p.team)?.short}</tspan></text>
              <line x1={sx(r.q[0])} x2={sx(r.q[4])} y1={y} y2={y} stroke={c} strokeWidth={1.5} />
              <rect x={sx(r.q[1])} y={y - 6} width={Math.max(2, sx(r.q[3]) - sx(r.q[1]))} height={12} fill={c} fillOpacity={0.3} stroke={c} />
              <line x1={sx(r.q[2])} x2={sx(r.q[2])} y1={y - 6} y2={y + 6} stroke={c} strokeWidth={2.5} />
              <PosMarker pos={r.p.pos} x={sx(r.xp)} y={y} r={4.5} opacity={1} style={{ stroke: "var(--panel)" }} />
              <text x={cols[0].x} y={y + 4} textAnchor="end" className="num" style={{ fill: "var(--text)", fontWeight: 650 }}>{fmt(r.xp, 1)}</text>
              <text x={cols[1].x} y={y + 4} textAnchor="end" className="num">{pct(r.haul)}</text>
              <text x={cols[2].x} y={y + 4} textAnchor="end" className="num">{fmt(r.p.own)}%</text>
            </g>
          );
        })}
      </svg>
      <PosLegend pos={[...new Set(rows.map((r) => r.p.pos))]} extra={<span>line 10–90% · box 25–75% · tick median · marker mean</span>} />
    </Fig>
  );
}

// ---------------------------------------------------------------- 2. value against price
function ValueFig({ top, setTip, n }: FigProps & { top: number[] }) {
  const label = useLabel();
  const { d, from, to, excluded, openPlayer } = useApp();
  const span = from === to ? `GW${from}` : `GW${from}–${to}`;
  const rows = useForecastRows(top);
  // the price curve per position, fitted on every probable starter (not just the top 25)
  const curves = useMemo(() => {
    const m = new Map<Pos, { price: number; xp: number }[]>();
    for (const pos of POSITIONS) {
      const ps = d.players.filter((p) => p.pos === pos && p.fixtures.some((f) => f.gw >= from && f.gw <= to && f.xi))
        .map((p) => ({ p, xp: p.fixtures.filter((f) => f.gw >= from && f.gw <= to && !excluded.has(fixtureKey(p.id, f.fixture))).reduce((s, f) => s + f.xp, 0) }));
      const fit = trend(ps, (r) => r.p.price, (r) => r.xp, 0.6);
      m.set(pos, ps.filter((r) => fit.get(r.p.id) != null).map((r) => ({ price: r.p.price, xp: fit.get(r.p.id)! })).sort((a, b) => a.price - b.price));
    }
    return m;
  }, [d, from, to, excluded]);
  if (!rows.length) return null;
  const typ = (r: FRow) => {
    const c = curves.get(r.p.pos)!;
    if (!c.length) return null;
    const gap = Math.min(...c.map((q) => Math.abs(q.price - r.p.price))), at = c.filter((q) => Math.abs(q.price - r.p.price) <= gap + 1e-9);
    return gap > 0.5 ? null : at.reduce((s, q) => s + q.xp, 0) / at.length;   // too few starters near this price to compare
  };
  // one point per price on the drawn curve (the leave-one-out fits differ slightly between players at the same price)
  const line = (pos: Pos) => { const by = new Map<number, number[]>(); for (const q of curves.get(pos)!) by.set(q.price, [...(by.get(q.price) ?? []), q.xp]);
    return [...by].map(([price, v]) => ({ price, xp: v.reduce((s, x) => s + x, 0) / v.length })); };
  const W = 900, H = 480, M = { l: 56, r: 24, t: 14, b: 46 };
  const x0 = Math.floor(Math.min(...rows.map((r) => r.p.price)) - 0.5), x1 = Math.ceil(Math.max(...rows.map((r) => r.p.price)) + 0.5);
  const y0 = Math.min(0, ...rows.map((r) => r.q[0])), y1 = Math.max(...rows.map((r) => r.q[4])) * 1.05;
  const sx = (v: number) => M.l + ((v - x0) / (x1 - x0)) * (W - M.l - M.r);
  const sy = (v: number) => H - M.b - ((v - y0) / (y1 - y0)) * (H - M.t - M.b);
  const shown = [...new Set(rows.map((r) => r.p.pos))];
  const res = (r: FRow) => { const t = typ(r); return t === null ? null : r.xp - t; };
  const ranked = rows.filter((r) => res(r) !== null).sort((a, b) => res(b)! - res(a)!);
  const labelled = [...ranked, ...rows.filter((r) => res(r) === null)];
  return (
    <Fig n={n} title={`Forecast value: expected points against price, ${span}`}
      caption={<>Markers are the model's xP; vertical lines span the 10th–90th percentiles of each player's points. Each curve is the xP a
        probable starter of that position typically has at that price, a local linear fit on <i>every</i> probable starter in the league
        (leave-one-out). Height above a player's curve is value for money; best value {ranked[0] ? <><b>{ranked[0].p.name}</b> ({signed(res(ranked[0])!)})</> : "–"},
        worst {ranked.length ? <><b>{ranked[ranked.length - 1].p.name}</b> ({signed(res(ranked[ranked.length - 1])!)})</> : "–"}. Where too few starters
        share a price (the most expensive players) there is no curve to compare against. The whiskers
        overlap heavily: price differences of £1–2m rarely separate two players' likely outcomes.</>}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", minWidth: 600, height: "auto" }} role="img" aria-label="xP against price">
        {ticks(y0, y1).map((t) => <g key={t}><line x1={M.l} x2={W - M.r} y1={sy(t)} y2={sy(t)} stroke="var(--line)" /><text x={M.l - 6} y={sy(t) + 4} textAnchor="end">{tk(t)}</text></g>)}
        {ticks(x0, x1, 10).map((t) => <text key={t} x={sx(t)} y={H - M.b + 16} textAnchor="middle">£{tk(t)}m</text>)}
        <AxisLabel x={(M.l + W - M.r) / 2} y={H - 6} text="price" />
        <AxisLabel x={14} y={(M.t + H - M.b) / 2} text={`expected points, ${span}`} rotate />
        {shown.map((pos) => <polyline key={pos} points={line(pos).filter((q) => q.price >= x0 && q.price <= x1).map((q) => `${sx(q.price)},${sy(q.xp)}`).join(" ")}
          fill="none" stroke={`var(--pos-${pos})`} strokeWidth={1.8} strokeDasharray="6 4" opacity={0.8} />)}
        {rows.map((r) => <line key={`w${r.p.id}`} x1={sx(r.p.price)} x2={sx(r.p.price)} y1={sy(r.q[0])} y2={sy(r.q[4])} stroke={`var(--pos-${r.p.pos})`} strokeWidth={1.3} opacity={0.45} />)}
        {rows.map((r) => (
          <PosMarker key={r.p.id} pos={r.p.pos} x={sx(r.p.price)} y={sy(r.xp)} r={5.5} opacity={0.9} onClick={() => openPlayer(r.p.id)}
            onMouseEnter={(e) => setTip({ x: e.clientX, y: e.clientY, body: <><b>{r.p.name}</b> · £{fmt(r.p.price)}m<br />xP {fmt(r.xp, 2)}{res(r) !== null ? <> · typical at the price {fmt(typ(r)!, 2)} ({signed(res(r)!, 2)})</> : " · too few starters at this price to compare"}<br />80% of outcomes {r.q[0]}–{r.q[4]} pts</> })}
            onMouseLeave={() => setTip(null)} />
        ))}
        {placeLabels(labelled, (r) => ({ x: sx(r.p.price), y: sy(r.xp), text: r.p.name }), W).map(({ item: r, x, y, anchor }) => (
          <text key={`l${r.p.id}`} x={x} y={y} textAnchor={anchor} style={{ fill: "var(--text)", fontWeight: 600 }}>{label(r.p)}</text>
        ))}
      </svg>
      <PosLegend pos={shown} extra={<span>dashed: league price curve · line: 10–90%</span>} />
    </Fig>
  );
}

// ---------------------------------------------------------------- 3. goals and assists against expectation (caterpillar)
function Expectation({ sp, w, wl, setTip, n }: FigProps & { sp: StatPlayer[]; w: Window; wl: string }) {
  const label = useLabel();
  const rows = sp.filter((p) => p.pos !== "GKP").map((p) => {
    const t = p.s[w];
    return { p, xg: t.npxg ?? 0, g: t.npg ?? 0, xa: t.fxa ?? 0, a: t.a ?? 0 };
  }).filter((r) => r.xg + r.xa >= 0.5).sort((a, b) => (b.xg + b.xa) - (a.xg + a.xa));
  if (!rows.length) return null;
  const RH = 21, L = 150, GAP = 40, W = 900, T = 34, B = 42, H = T + rows.length * RH + B, PW = (W - L - GAP - 20) / 2;
  const lim = (lam: number) => [qcont(lam, 0.025) - lam, qcont(lam, 0.975) - lam];
  const panels = [
    { key: "g", title: "Non-penalty goals − npxG", obs: (r: typeof rows[0]) => r.g, lam: (r: typeof rows[0]) => r.xg, x0: L },
    { key: "a", title: "Assists − expected assists", obs: (r: typeof rows[0]) => r.a, lam: (r: typeof rows[0]) => r.xa, x0: L + PW + GAP },
  ];
  const ext = Math.max(2, ...rows.flatMap((r) => panels.flatMap((pn) => [Math.abs(pn.obs(r) - pn.lam(r)), ...lim(pn.lam(r)).map(Math.abs)]))) * 1.08;
  const yy = (i: number) => T + i * RH + RH / 2;
  let outside = 0, cells = 0;
  return (
    <Fig n={n} title="Finishing and creating against expectation"
      caption={<>For each player (outfield, at least 0.5 npxG + xA, {wl}), the marker is the actual count minus the expected count. The grey bar is
        the 95% range that count would fall in by luck alone if the player converted exactly at expectation (Poisson, Spiegelhalter's
        continuous limits); markers outside it are coloured: blue above, red below. Of {rows.length * 2} comparisons, about {fmt(0.05 * rows.length * 2, 0)} would fall
        outside by chance, so a single coloured marker is weak evidence; a player outside on both, or on the same side across seasons, is
        stronger. Expected goals are Understat's npxG; expected assists are FPL's (Opta) xA, which counts only passes that lead to shots,
        whereas FPL also awards assists for rebounds and penalties won, so assists sit above xA for most players.</>}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", minWidth: 640, height: "auto" }} role="img" aria-label="goals and assists against expectation">
        {rows.map((_, i) => i % 2 === 0 && <rect key={`b${i}`} x={0} y={T + i * RH} width={W} height={RH} fill="var(--panel-2)" opacity={0.5} />)}
        {panels.map((pn) => {
          const sx = (v: number) => pn.x0 + ((v + ext) / (2 * ext)) * PW;
          return (
            <g key={pn.key}>
              <text x={pn.x0 + PW / 2} y={T - 14} textAnchor="middle" style={{ fill: "var(--text)", fontWeight: 650, fontSize: 12 }}>{pn.title}</text>
              {ticks(-ext, ext, 6).map((t) => <g key={t}><line x1={sx(t)} x2={sx(t)} y1={T} y2={H - B} stroke="var(--line)" /><text x={sx(t)} y={H - B + 14} textAnchor="middle">{t > 0 ? `+${tk(t)}` : tk(t)}</text></g>)}
              <line x1={sx(0)} x2={sx(0)} y1={T} y2={H - B} stroke="var(--text)" opacity={0.6} />
              {rows.map((r, i) => {
                const lam = pn.lam(r), o = pn.obs(r), [lo, hi] = lim(lam), res = o - lam, y = yy(i);
                const out = res > hi ? "var(--good)" : res < lo ? "var(--bad)" : null;
                cells++; if (out) outside++;
                return (
                  <g key={r.p.id} onMouseEnter={(e) => setTip({ x: e.clientX, y: e.clientY, body: <><b>{r.p.name}</b><br />{o} {pn.key === "g" ? "non-penalty goals" : "assists"} from {fmt(lam, 2)} expected ({signed(res, 2)})<br />95% range at expectation: {fmt(Math.max(0, lam + lo), 1)}–{fmt(lam + hi, 1)}</> })} onMouseLeave={() => setTip(null)}>
                    <rect x={sx(lo)} y={y - 4} width={sx(hi) - sx(lo)} height={8} rx={4} fill="var(--muted)" opacity={0.25} />
                    <circle cx={sx(res)} cy={y} r={4.5} fill={out ?? "var(--panel)"} stroke={out ?? "var(--text)"} strokeWidth={1.5} />
                  </g>
                );
              })}
            </g>
          );
        })}
        {rows.map((r, i) => <text key={`n${r.p.id}`} x={L - 10} y={yy(i) + 4} textAnchor="end" style={{ fill: "var(--text)", fontSize: 12 }}>{label(r.p)} <tspan style={{ fill: `var(--pos-${r.p.pos})` }}>{POS_SHAPE[r.p.pos]}</tspan></text>)}
      </svg>
      <div className="legend"><span><i style={{ background: "var(--muted)", opacity: 0.35 }} />95% range at expectation</span><span><i style={{ background: "var(--good)" }} />above</span><span><i style={{ background: "var(--bad)" }} />below</span><span>{outside} of {cells} outside</span></div>
    </Fig>
  );
}

// ---------------------------------------------------------------- 4. shot volume against shot quality
function ShotProfile({ sp, w, wl, all, setTip, n }: FigProps & { sp: StatPlayer[]; w: Window; wl: string; all: StatPlayer[] }) {
  const label = useLabel();
  const { openPlayer } = useApp();
  const pt = (p: StatPlayer) => { const t = p.s[w], m = t.mins ?? 0, s = t.shots ?? 0; return { p, vol: m ? (90 * s) / m : 0, q: s ? (t.npxg ?? 0) / s : 0, shots: s, mins: m }; };
  const rows = sp.filter((p) => p.pos !== "GKP" && (p.s[w].shots ?? 0) >= (w === "season" ? 5 : 3)).map(pt);
  if (rows.length < 2) return null;
  // league medians among outfielders with the same shot floor and 270+ minutes, for reference
  const lg = all.filter((p) => p.pos !== "GKP" && (p.s[w].mins ?? 0) >= 270 && (p.s[w].shots ?? 0) >= (w === "season" ? 5 : 3)).map(pt);
  const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  const W = 900, H = 470, M = { l: 60, r: 70, t: 14, b: 46 };
  const x1 = Math.max(...rows.map((r) => r.vol)) * 1.1, y1 = Math.max(...rows.map((r) => r.q)) * 1.12;
  const sx = (v: number) => M.l + (v / x1) * (W - M.l - M.r);
  const sy = (v: number) => H - M.b - (v / y1) * (H - M.t - M.b);
  const isos = [0.1, 0.2, 0.3, 0.45, 0.6, 0.8, 1.0].filter((c) => c < x1 * y1);
  const curve = (c: number) => Array.from({ length: 80 }, (_, i) => c / y1 + ((x1 - c / y1) * i) / 79).map((v) => `${sx(v)},${sy(Math.min(y1, c / v))}`).join(" ");
  const shown = [...new Set(rows.map((r) => r.p.pos))];
  return (
    <Fig n={n} title="Shot volume against shot quality"
      caption={<>Shots per 90 minutes against average non-penalty xG per shot ({wl}; players with at least {w === "season" ? 5 : 3} shots). Their product
        is npxG per 90, so each curve joins players with the same expected goal threat: <i>how</i> a player gets there matters for
        variance, since a few high-quality chances are lumpier than many speculative ones. Dotted lines are league medians for outfielders
        with 270+ minutes. Larger markers mean more shots; the smallest are the least certain.</>}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", minWidth: 600, height: "auto" }} role="img" aria-label="shots per 90 against xG per shot">
        {ticks(0, y1).map((t) => <g key={t}><line x1={M.l} x2={W - M.r} y1={sy(t)} y2={sy(t)} stroke="var(--line)" /><text x={M.l - 6} y={sy(t) + 4} textAnchor="end">{tk(t)}</text></g>)}
        {ticks(0, x1).map((t) => <text key={t} x={sx(t)} y={H - M.b + 16} textAnchor="middle">{tk(t)}</text>)}
        <AxisLabel x={(M.l + W - M.r) / 2} y={H - 6} text="shots per 90" />
        <AxisLabel x={14} y={(M.t + H - M.b) / 2} text="npxG per shot" rotate />
        {isos.map((c) => (
          <g key={c}>
            <polyline points={curve(c)} fill="none" stroke="var(--accent)" strokeWidth={1} opacity={0.45} />
            <text x={W - M.r + 4} y={sy(c / x1) + 4} style={{ fill: "var(--accent)", fontSize: 10.5 }}>{c.toFixed(2)}/90</text>
          </g>
        ))}
        <line x1={sx(med(lg.map((r) => r.vol)))} x2={sx(med(lg.map((r) => r.vol)))} y1={M.t} y2={H - M.b} stroke="var(--muted)" strokeDasharray="2 4" />
        <line x1={M.l} x2={W - M.r} y1={sy(med(lg.map((r) => r.q)))} y2={sy(med(lg.map((r) => r.q)))} stroke="var(--muted)" strokeDasharray="2 4" />
        {rows.map((r) => (
          <PosMarker key={r.p.id} pos={r.p.pos} x={sx(r.vol)} y={sy(r.q)} r={3 + Math.sqrt(r.shots) * 0.9} opacity={0.75} onClick={() => openPlayer(r.p.id)}
            onMouseEnter={(e) => setTip({ x: e.clientX, y: e.clientY, body: <><b>{r.p.name}</b><br />{r.shots} shots in {r.mins} mins · {fmt(r.vol, 2)} per 90<br />{fmt(r.q, 3)} npxG per shot · {fmt(r.vol * r.q, 2)} npxG per 90</> })}
            onMouseLeave={() => setTip(null)} />
        ))}
        {placeLabels([...rows].sort((a, b) => b.vol * b.q - a.vol * a.q), (r) => ({ x: sx(r.vol), y: sy(r.q), text: r.p.name }), W - M.r).map(({ item: r, x, y, anchor }) => (
          <text key={`l${r.p.id}`} x={x} y={y} textAnchor={anchor} style={{ fill: "var(--text)", fontWeight: 600 }}>{label(r.p)}</text>
        ))}
      </svg>
      <PosLegend pos={shown} extra={<span style={{ color: "var(--accent)" }}>curves: equal npxG per 90</span>} />
    </Fig>
  );
}

// ---------------------------------------------------------------- 5. per-match rates with Wilson intervals
function Rates({ w, wl, all, mine, setTip, n }: FigProps & { w: Window; wl: string; all: StatPlayer[]; mine: Set<number> }) {
  const label = useLabel();
  const minN = w === "season" ? 3 : 2;
  const panels = [
    { key: "dc", title: "Defensive-contribution points per appearance", pos: ["DEF", "MID"] as Pos[], k: (p: StatPlayer) => p.s[w].dc_hits ?? 0, n: (p: StatPlayer) => p.s[w].apps ?? 0, unit: "appearances" },
    { key: "cs", title: "Clean sheets per start", pos: ["GKP", "DEF"] as Pos[], k: (p: StatPlayer) => p.s[w].cs ?? 0, n: (p: StatPlayer) => p.s[w].starts ?? 0, unit: "starts" },
  ];
  return (
    <Fig n={n} title="Per-match rates, with 95% intervals"
      caption={<>The two bonus-point routes for defenders. Left: the share of appearances in which a player reached the defensive-contribution
        threshold (2 points: 10 for defenders, 12 for midfielders). Right: clean sheets per start (FPL counts a clean sheet only with 60+
        minutes, so a player subbed early can start without one). Bars are Wilson 95% intervals: five in ten is consistent with
        anything from about 24% to 76%, so rankings inside the pack mean little. Dashed lines are the league rate for that position
        (players with {minN}+ {"matches"}), {wl}.</>}>
      {(() => {
        const data = panels.map((pn) => ({
          pn,
          rows: pickTop(all.filter((p) => pn.pos.includes(p.pos) && pn.n(p) >= minN), pn.k, 20, mine).map((p) => ({ p, k: pn.k(p), m: pn.n(p) }))
            .map((r) => ({ ...r, rate: r.k / r.m, ci: wilson(r.k, r.m) })).sort((a, b) => b.rate - a.rate),
          lg: (pos: Pos) => { const ps = all.filter((p) => p.pos === pos && pn.n(p) >= minN); const k = ps.reduce((s, p) => s + pn.k(p), 0), m = ps.reduce((s, p) => s + pn.n(p), 0); return m ? k / m : 0; },
        }));
        const RH = 21, PW = 450, L = 140, T = 40, B = 36, W = 2 * PW;
        const H = T + Math.max(1, ...data.map((x) => x.rows.length)) * RH + B;
        return (
          <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", minWidth: 640, height: "auto" }} role="img" aria-label="per-match rates with Wilson intervals">
            {data.map(({ pn, rows, lg }, j) => {
              const ox = j * PW, sx = (v: number) => ox + L + v * (PW - L - 24), bottom = T + rows.length * RH;
              return (
                <g key={pn.key}>
                  <text x={sx(0.5)} y={14} textAnchor="middle" style={{ fill: "var(--text)", fontWeight: 650, fontSize: 12 }}>{pn.title}</text>
                  {rows.map((_, i) => i % 2 === 0 && <rect key={`b${i}`} x={ox} y={T + i * RH} width={PW - 12} height={RH} fill="var(--panel-2)" opacity={0.5} />)}
                  {[0, 0.25, 0.5, 0.75, 1].map((t) => <g key={t}><line x1={sx(t)} x2={sx(t)} y1={T} y2={bottom} stroke="var(--line)" /><text x={sx(t)} y={bottom + 14} textAnchor="middle">{100 * t}%</text></g>)}
                  {[...pn.pos].sort((a, b) => lg(a) - lg(b)).map((pos, q) => <g key={pos}><line x1={sx(lg(pos))} x2={sx(lg(pos))} y1={T} y2={bottom} stroke={`var(--pos-${pos})`} strokeDasharray="5 4" />
                    <text x={sx(lg(pos))} y={T - 5} textAnchor={q === 0 ? "end" : "start"} dx={q === 0 ? -3 : 3} style={{ fill: `var(--pos-${pos})`, fontSize: 10 }}>{pos} avg {pct(lg(pos))}</text></g>)}
                  {rows.map((r, i) => {
                    const y = T + i * RH + RH / 2, c = `var(--pos-${r.p.pos})`;
                    return (
                      <g key={r.p.id} onMouseEnter={(e) => setTip({ x: e.clientX, y: e.clientY, body: <><b>{r.p.name}</b><br />{r.k} of {r.m} {pn.unit} ({pct(r.rate)})<br />95% interval {pct(r.ci[0])}–{pct(r.ci[1])}</> })} onMouseLeave={() => setTip(null)}>
                        <text x={ox + L - 8} y={y + 4} textAnchor="end" style={{ fill: "var(--text)", fontSize: 12 }}>{label(r.p)} <tspan style={{ fill: "var(--muted)", fontSize: 10.5 }}>{r.k}/{r.m}</tspan></text>
                        <line x1={sx(r.ci[0])} x2={sx(r.ci[1])} y1={y} y2={y} stroke={c} strokeWidth={2} opacity={0.55} />
                        <PosMarker pos={r.p.pos} x={sx(r.rate)} y={y} r={4.5} opacity={1} />
                      </g>
                    );
                  })}
                  {!rows.length && <text x={ox + L} y={T + 14}>No qualifying players.</text>}
                </g>
              );
            })}
          </svg>
        );
      })()}
    </Fig>
  );
}

// ---------------------------------------------------------------- 6. last six matches (heat map)
function FormHeat({ sp, doc, setTip, n }: FigProps & { sp: StatPlayer[]; doc: StatsDoc }) {
  const label = useLabel();
  const { d, openPlayer } = useApp();
  const rows = sp.filter((p) => p.recent?.length).map((p) => {
    const ms = [...p.recent!].reverse().slice(-6);   // oldest first
    return { p, ms, pts: ms.reduce((s, m) => s + m.pts, 0), xgi: ms.reduce((s, m) => s + m.xg + m.xa, 0), mins: ms.reduce((s, m) => s + m.mins, 0) };
  }).sort((a, b) => b.pts - a.pts);
  if (!rows.length) return null;
  const K = Math.max(...rows.map((r) => r.ms.length));
  const RH = 26, L = 150, CW = 60, W = L + K * CW + 190, T = 30, B = 14, H = T + rows.length * RH + B;
  const fill = (pts: number) => Math.max(0, Math.min(1, (pts - 1) / 11));
  return (
    <Fig n={n} title="The last six matches"
      caption={<>FPL points in each of the player's team's last six league matches (oldest on the left, through GW{doc.through_gw}); shading
        rises with points, from 2 (a full appearance with no returns) to 12+. Each cell's small figure is that match's xG + xA: a run of pale
        cells with healthy xG + xA is returns not yet arriving, rather than a player out of form. A dash means the player did not play.
        Sorted by points over the six. Single-match points are noisy, so read rows rather than cells.</>}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", minWidth: 600, height: "auto" }} role="img" aria-label="points heat map over the last six matches">
        {Array.from({ length: K }, (_, j) => <text key={j} x={L + j * CW + CW / 2} y={T - 10} textAnchor="middle">{j === K - 1 ? "latest" : `−${K - 1 - j}`}</text>)}
        {["pts", "xG+xA", "mins"].map((h, j) => <text key={h} x={L + K * CW + 50 + j * 60} y={T - 10} textAnchor="end" style={{ fontWeight: 650 }}>{h}</text>)}
        {rows.map((r, i) => {
          const y = T + i * RH;
          return (
            <g key={r.p.id}>
              <text x={L - 10} y={y + RH / 2 + 4} textAnchor="end" style={{ fill: "var(--text)", fontSize: 12, cursor: "pointer" }} onClick={() => openPlayer(r.p.id)}>{label(r.p)} <tspan style={{ fill: `var(--pos-${r.p.pos})` }}>{POS_SHAPE[r.p.pos]}</tspan></text>
              {r.ms.map((m, j) => {
                const x = L + (K - r.ms.length + j) * CW, played = m.mins > 0, t = fill(m.pts);
                return (
                  <g key={j} onMouseEnter={(e) => setTip({ x: e.clientX, y: e.clientY, body: <><b>{r.p.name}</b> · GW{m.gw} {m.home ? "v" : "at"} {d.teams.get(m.opp)?.short}{m.score ? ` (${m.score})` : ""}<br />{played ? <>{m.mins} mins · {m.pts} pts · {m.g} G {m.a} A · xG {fmt(m.xg, 2)} xA {fmt(m.xa, 2)}{m.bonus ? ` · ${m.bonus} bonus` : ""}</> : "did not play"}</> })} onMouseLeave={() => setTip(null)}>
                    <rect x={x + 2} y={y + 2} width={CW - 4} height={RH - 4} rx={4} fill={played ? "var(--heat)" : "var(--panel-2)"} fillOpacity={played ? 0.08 + 0.92 * t : 1} />
                    <text x={x + CW / 2 - 4} y={y + RH / 2 + 4} textAnchor="end" className="num" style={{ fill: played && t > 0.6 ? "var(--heat-ink)" : "var(--text)", fontWeight: 650, fontSize: 12 }}>{played ? m.pts : "–"}</text>
                    {played && <text x={x + CW / 2} y={y + RH / 2 + 4} className="num" style={{ fill: t > 0.6 ? "var(--heat-ink)" : "var(--muted)", fontSize: 9.5 }}>{(m.xg + m.xa).toFixed(1)}</text>}
                  </g>
                );
              })}
              <text x={L + K * CW + 50} y={y + RH / 2 + 4} textAnchor="end" className="num" style={{ fill: "var(--text)", fontWeight: 650 }}>{r.pts}</text>
              <text x={L + K * CW + 110} y={y + RH / 2 + 4} textAnchor="end" className="num">{r.xgi.toFixed(2)}</text>
              <text x={L + K * CW + 170} y={y + RH / 2 + 4} textAnchor="end" className="num">{r.mins}</text>
            </g>
          );
        })}
      </svg>
    </Fig>
  );
}
