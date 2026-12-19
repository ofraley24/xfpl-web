// How the model is doing this gameweek, live: cumulative points scored by the players in the forecast against the
// points the model expected from them, kickoff slot by kickoff slot. Shown on the Overview while a gameweek is on.
import { useMemo, useState } from "react";
import { fmt, useApp, type Derived } from "../data";
import { fixtureDone, type FplFixture, type FplLiveEl } from "../live";

export interface Slot {
  t: string;               // kickoff time (ISO)
  label: string;           // "Sat 12:30"
  matches: string[];       // "ARS 2–1 CHE" or "ARS v CHE"
  expected: number;        // model xP for the slot's matches (full model)
  actual: number | null;   // points scored so far (null: not started)
  expSoFar: number;        // xP for the minutes played so far
  live: boolean;           // a match in the slot is in play
  cumExp: number;          // cumulative expected over the whole gameweek
  cumExpSoFar: number;     // cumulative expected for the minutes played
  cumAct: number | null;
}

/** Per kickoff slot: what the model expected from the forecast's players and what they have scored. */
export function modelSlots(d: Derived, fixtures: FplFixture[], live: FplLiveEl[]): Slot[] {
  const fx = fixtures.filter((f) => f.kickoff_time).sort((a, b) => a.kickoff_time!.localeCompare(b.kickoff_time!));
  // expected per fixture: full-model xP of every player in the forecast with that fixture
  const exp = new Map<number, number>();
  for (const p of d.fc.players) for (const pf of p.fixtures) if (pf.gw === fx[0]?.event) exp.set(pf.fixture, (exp.get(pf.fixture) ?? 0) + (pf.full?.xp ?? pf.xp));
  // actual per fixture: each forecast player's points in that fixture (FPL's per-fixture breakdown)
  const act = new Map<number, number>();
  for (const e of live) {
    if (!d.byId.has(e.id)) continue;
    for (const x of e.explain) {
      act.set(x.fixture, (act.get(x.fixture) ?? 0) + x.stats.reduce((s, st) => s + st.points, 0));
    }
  }
  const teams = d.teams;
  const bySlot = new Map<string, FplFixture[]>();
  for (const f of fx) bySlot.set(f.kickoff_time!, [...(bySlot.get(f.kickoff_time!) ?? []), f]);
  let cumExp = 0, cumExpSoFar = 0, cumAct = 0, anyStarted = false;
  return [...bySlot.entries()].map(([t, fs]) => {
    const expected = fs.reduce((s, f) => s + (exp.get(f.id) ?? 0), 0);
    const started = fs.filter((f) => f.started);
    const expSoFar = started.reduce((s, f) => s + (exp.get(f.id) ?? 0) * (fixtureDone(f) ? 1 : Math.min(f.minutes, 90) / 90), 0);
    const actual = started.length ? started.reduce((s, f) => s + (act.get(f.id) ?? 0), 0) : null;
    cumExp += expected; cumExpSoFar += expSoFar;
    if (actual != null) { cumAct += actual; anyStarted = true; }
    const name = (id: number) => teams.get(id)?.short ?? "?";
    return {
      t, label: new Date(t).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" }),
      matches: fs.map((f) => f.started ? `${name(f.team_h)} ${f.team_h_score ?? 0}–${f.team_a_score ?? 0} ${name(f.team_a)}${fixtureDone(f) ? "" : ` ${f.minutes}'`}` : `${name(f.team_h)} v ${name(f.team_a)}`),
      expected, actual, expSoFar, live: fs.some((f) => f.started && !fixtureDone(f)),
      cumExp, cumExpSoFar, cumAct: actual != null && anyStarted ? cumAct : null,
    };
  });
}

/** Cumulative expected vs actual points through the gameweek. The expected line runs to the end of the gameweek
 *  (dashed where the matches are still to come); the actual line stops at the latest match started. */
export function ModelLive({ fixtures, live }: { fixtures: FplFixture[]; live: FplLiveEl[] }) {
  const { d } = useApp();
  const slots = useMemo(() => modelSlots(d, fixtures, live), [d, fixtures, live]);
  const [hover, setHover] = useState<number | null>(null);
  const played = slots.filter((s) => s.actual != null);
  if (!slots.length) return null;

  const W = 640, H = 250, M = { l: 44, r: 70, t: 14, b: 30 };
  const n = slots.length;
  const sx = (i: number) => M.l + (n === 1 ? 0 : (i / (n - 1)) * (W - M.l - M.r));
  const top = Math.max(slots[n - 1].cumExp, ...played.map((s) => s.cumAct ?? 0)) * 1.05;
  const sy = (v: number) => H - M.b - (v / top) * (H - M.t - M.b);
  const step = top > 600 ? 200 : top > 300 ? 100 : 50;
  const ticks = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step);
  const lastPlayed = played.length - 1;
  const line = (pts: [number, number][]) => pts.map(([x, y]) => `${x},${y}`).join(" ");
  // expected: solid up to the last slot started (minutes-weighted where in play), dashed for the rest
  const expDone = slots.slice(0, lastPlayed + 1).map((s, i): [number, number] => [sx(i), sy(s.cumExpSoFar)]);
  // from the latest slot on, the rest of the gameweek at full expectation (unplayed minutes included)
  const expRest = slots.map((s, i): [number, number] => [sx(i), sy(i === lastPlayed ? s.cumExpSoFar : s.cumExp)]).slice(Math.max(0, lastPlayed));
  const act = played.map((s, i): [number, number] => [sx(i), sy(s.cumAct!)]);
  const last = played[lastPlayed];
  const diff = last ? last.cumAct! - last.cumExpSoFar : 0;
  const h = hover != null ? slots[hover] : null;

  return (
    <div>
      {last ? (
        <p className="sub" style={{ margin: "0 0 8px" }}>
          So far the forecast's players have scored <b>{Math.round(last.cumAct!)}</b> points against <b>{Math.round(last.cumExpSoFar)}</b> expected
          for the minutes played ({diff >= 0 ? "+" : "−"}{fmt(Math.abs(100 * diff / Math.max(1, last.cumExpSoFar)), 0)}%).
        </p>
      ) : <p className="sub" style={{ margin: "0 0 8px" }}>The model expects {Math.round(slots[n - 1].cumExp)} points from the forecast's players this gameweek.</p>}
      <div className="row" style={{ gap: 16, fontSize: 12.5, marginBottom: 4 }}>
        <span><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--series-1)" strokeWidth={2} /></svg> Model expected</span>
        <span><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--series-2)" strokeWidth={2} /></svg> Actual</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} className="chart" onMouseLeave={() => setHover(null)}>
        {ticks.map((v) => <g key={v}><line x1={M.l} x2={W - M.r} y1={sy(v)} y2={sy(v)} stroke="var(--line)" /><text x={M.l - 6} y={sy(v) + 4} textAnchor="end" style={{ fill: "var(--faint)", fontSize: 11 }}>{v}</text></g>)}
        {slots.map((s, i) => (i === 0 || i === n - 1 || s.label.slice(0, 3) !== slots[i - 1].label.slice(0, 3)) && (
          <text key={s.t} x={sx(i)} y={H - 10} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} style={{ fill: "var(--faint)", fontSize: 11 }}>{s.label}</text>
        ))}
        {hover != null && <line x1={sx(hover)} x2={sx(hover)} y1={M.t} y2={H - M.b} stroke="var(--line-strong)" />}
        <polyline fill="none" stroke="var(--series-1)" strokeWidth={2} points={line(expDone)} />
        <polyline fill="none" stroke="var(--series-1)" strokeWidth={2} strokeDasharray="5 4" opacity={0.7} points={line(expRest)} />
        <polyline fill="none" stroke="var(--series-2)" strokeWidth={2} points={line(act)} />
        {act.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={played[i].live ? 5 : 3.5} fill={played[i].live ? "var(--panel)" : "var(--series-2)"} stroke="var(--series-2)" strokeWidth={2} />)}
        {last && <>
          <text x={act[lastPlayed][0] + 8} y={act[lastPlayed][1] + (diff >= 0 ? -6 : 14)} style={{ fill: "var(--text)", fontSize: 12, fontWeight: 600 }}>{Math.round(last.cumAct!)}</text>
          <text x={expDone[lastPlayed][0] + 8} y={expDone[lastPlayed][1] + (diff >= 0 ? 14 : -6)} style={{ fill: "var(--muted)", fontSize: 12 }}>{Math.round(last.cumExpSoFar)}</text>
        </>}
        <text x={sx(n - 1) + 6} y={sy(slots[n - 1].cumExp) + 4} style={{ fill: "var(--muted)", fontSize: 11 }}>{Math.round(slots[n - 1].cumExp)} xP</text>
        {/* hover targets: one band per slot */}
        {slots.map((s, i) => {
          const x0 = i === 0 ? M.l : (sx(i - 1) + sx(i)) / 2, x1 = i === n - 1 ? W - M.r : (sx(i) + sx(i + 1)) / 2;
          return <rect key={s.t} x={x0} y={M.t} width={Math.max(1, x1 - x0)} height={H - M.t - M.b} fill="transparent" onMouseEnter={() => setHover(i)} />;
        })}
      </svg>
      <div style={{ minHeight: 44, fontSize: 12.5, marginTop: 4 }} className="muted">
        {h ? (
          <><b style={{ color: "var(--text)" }}>{h.label}</b> · {h.matches.join(" · ")}<br />
            {h.actual != null
              ? <>scored <b style={{ color: "var(--text)" }}>{Math.round(h.actual)}</b> vs {Math.round(h.expSoFar)} expected{h.live ? " for the minutes so far" : ""} · running total {Math.round(h.cumAct!)} vs {Math.round(h.cumExpSoFar)}</>
              : <>expected {Math.round(h.expected)} points · not started</>}</>
        ) : <span className="faint">Hover the chart for each kickoff's matches and points.</span>}
      </div>
    </div>
  );
}
