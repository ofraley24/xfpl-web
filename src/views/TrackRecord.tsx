import { useState, type ReactNode } from "react";
import { useApp, useStored } from "../data";
import { Tooltip } from "../Tooltip";
import { Notes } from "../ui";
import { useTrack, type TrackMetrics } from "../evidence";

const snapTime = (s: string) => new Date(s.replace(/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/, "$1-$2-$3T$4:$5:$6Z"));
const when = (d: Date) => d.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const COLS: [keyof TrackMetrics, string, string, number][] = [
  ["mae", "MAE ↓", "mean absolute error, points", 3], ["rmse", "RMSE ↓", "root mean squared error", 3],
  ["rank", "Rank corr. ↑", "within-gameweek Spearman correlation with actual points", 3],
  ["top10", "Top 10 ↑", "mean actual points of each method's ten highest forecasts", 2],
  ["bias", "Bias", "mean forecast minus actual: negative means under-forecast", 2], ["ratio", "Actual / forecast", "1 is calibrated", 3],
];

type Pop = "start" | "full";
type Bench = "fpl_deadline" | "fpl_same";
type Row = { gw: number; n: number; model: TrackMetrics; fpl: TrackMetrics };

/** Per-metric verdict for one gameweek: did the model beat FPL? Ties at display precision count as draws. */
const METRICS: { k: keyof TrackMetrics; title: string; short: string; better: "lower" | "higher" | "one"; dp: number; sub: string }[] = [
  { k: "mae", title: "Smaller errors", short: "error", better: "lower", dp: 2, sub: "mean absolute error, points · lower is better" },
  { k: "rank", title: "Better order", short: "order", better: "higher", dp: 2, sub: "within-gameweek rank correlation with actual points · higher is better" },
  { k: "top10", title: "Better top 10", short: "top 10", better: "higher", dp: 1, sub: "mean actual points of each method's ten highest forecasts · higher is better" },
  { k: "ratio", title: "Honest level", short: "level", better: "one", dp: 2, sub: "actual ÷ forecast · 1 means neither over- nor under-selling" },
];
const score = (m: (typeof METRICS)[number], v: number) => (m.better === "lower" ? -v : m.better === "higher" ? v : -Math.abs(v - 1));
const verdict = (m: (typeof METRICS)[number], a: number, b: number): "W" | "D" | "L" => {
  const r = (x: number) => Number(x.toFixed(m.dp));
  const sa = score(m, r(a)), sb = score(m, r(b));
  return sa > sb ? "W" : sa < sb ? "L" : "D";
};

export default function TrackRecord() {
  const { d } = useApp();
  const { v: tr, err } = useTrack();
  const [pop, setPop] = useStored<Pop>("tr:pop", "start");
  const [bench, setBench] = useStored<Bench>("tr:bench", "fpl_deadline");
  const fc = d.fc;
  const hasFull = !!tr?.full_overall;
  const usePop: Pop = pop === "full" && hasFull ? "full" : "start";
  const rows: Row[] = !tr ? [] : (usePop === "full" ? tr.full_gameweeks ?? [] : tr.gameweeks).map((g) => ({ gw: g.gw, n: g.n, model: g.model, fpl: g[bench] }));
  const ov = !tr ? null : usePop === "full" ? tr.full_overall : tr.overall;
  const wins = METRICS.map((m) => rows.map((r) => verdict(m, r.model[m.k], r.fpl[m.k])));
  const benchName = bench === "fpl_deadline" ? "FPL at the deadline" : "FPL, same moment";

  return (
    <div className="grid" style={{ gap: 26 }}>
      <header>
        <div className="kicker">Method · live</div>
        <h1>Track record</h1>
        <p className="lede">Every forecast locked before the deadline, scored against FPL's own projection once the gameweek is over.</p>
      </header>

      {err && <div className="panel">No track record file yet ({err}).</div>}
      {tr && !tr.overall && (
        <div className="panel">
          <h3>The first results arrive after gameweek {tr.locked[0]?.gw ?? fc.deadline_gw}</h3>
          <table className="plain">
            <thead><tr><th>Gameweek</th><th>Forecast locked</th><th>Deadline</th><th>Status</th></tr></thead>
            <tbody>{tr.locked.map((l) => (
              <tr key={l.gw}><td>GW{l.gw}</td><td>{when(snapTime(l.snapshot))}</td><td>{when(new Date(l.deadline))}</td><td>{l.scored ? "scored" : "waiting for the final whistle"}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}

      {tr?.overall && ov && (
        <>
          <section className="panel">
            <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
              <h2 style={{ margin: 0 }}>Form guide <span className="faint" style={{ fontSize: 16, fontWeight: 400 }}>· this model vs {benchName}</span></h2>
              <div className="row" style={{ gap: 14 }}>
                {hasFull && <div className="seg">
                  <button className={usePop === "start" ? "on" : ""} onClick={() => setPop("start")} title="Players who started every fixture, xP if he starts">Starters</button>
                  <button className={usePop === "full" ? "on" : ""} onClick={() => setPop("full")} title="Every registered player, played or not, full model">Every player</button>
                </div>}
                <div className="seg">
                  <button className={bench === "fpl_deadline" ? "on" : ""} onClick={() => setBench("fpl_deadline")} title="FPL's last projection before the deadline: has seen later team news">FPL at deadline</button>
                  <button className={bench === "fpl_same" ? "on" : ""} onClick={() => setBench("fpl_same")} title="FPL's projection from the same snapshot the forecast was built from">FPL same moment</button>
                </div>
              </div>
            </div>
            <div className="form-guide">
              {METRICS.map((m, i) => {
                const w = wins[i].filter((x) => x === "W").length, l = wins[i].filter((x) => x === "L").length, dr = wins[i].length - w - l;
                return (
                  <div key={m.k} className="fg-row">
                    <div className="fg-l"><b>{m.title}</b><span className="faint">{m.sub.split(" · ")[0]}</span></div>
                    <div className="fg-tiles">{rows.map((r, j) => (
                      <span key={r.gw} className={`fg-t fg-${wins[i][j]}`} title={`GW${r.gw}: model ${r.model[m.k].toFixed(m.dp)} · ${benchName} ${r.fpl[m.k].toFixed(m.dp)}`}>
                        <b>{wins[i][j]}</b><i>{r.gw}</i></span>))}</div>
                    <div className="fg-tally serif">{w}<span className="faint">–</span>{l}{dr ? <span className="faint" style={{ fontSize: 14 }}> ({dr} drawn)</span> : null}</div>
                  </div>
                );
              })}
            </div>
            <p className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>
              {ov.gws} gameweeks · {ov.n.toLocaleString()} {usePop === "full" ? "player-gameweeks, every registered player" : "starter-gameweeks"} · W = this model did better that gameweek, L = FPL did
            </p>
          </section>

          <section>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
              <h3 style={{ margin: 0 }}>Gameweek by gameweek</h3>
              <span className="legend" style={{ margin: 0 }}><span><i className="dotkey" style={{ background: "var(--accent)" }} />this model</span>
                <span><i className="dotkey" style={{ background: "transparent", boxShadow: "inset 0 0 0 1.5px var(--faint)" }} />{benchName}</span></span>
            </div>
            <div className="sm-grid">
              {METRICS.map((m) => <PairDots key={m.k} m={m} rows={rows} all={{ model: ov.model, fpl: ov[bench] }} bench={benchName} />)}
            </div>
          </section>

          <details className="tables">
            <summary>All the numbers</summary>
            <Compare rows={[["This model", ov.model, true], ["FPL, same moment", ov.fpl_same, false], ["FPL, at the deadline", ov.fpl_deadline, false]]} />
            {(usePop === "full" ? tr.full_gameweeks ?? [] : tr.gameweeks).slice().reverse().map((g) => (
              <div key={g.gw} style={{ marginTop: 14 }}>
                <div className="row" style={{ justifyContent: "space-between" }}><b className="serif" style={{ fontSize: 17 }}>Gameweek {g.gw}</b>
                  <span className="faint">{g.n} players · forecast locked {when(snapTime(tr.gameweeks.find((x) => x.gw === g.gw)?.forecast_snapshot ?? ""))}</span></div>
                <Compare rows={[["This model", g.model, true], ["FPL, same moment", g.fpl_same, false], ["FPL, at the deadline", g.fpl_deadline, false]]} />
              </div>
            ))}
          </details>
        </>
      )}

      <section className="panel">
        <h3>This week's forecast</h3>
        <table className="plain">
          <tbody>
            <tr><td className="muted">Decision time</td><td>GW{fc.deadline_gw} deadline, {when(new Date(fc.deadline_utc))}</td></tr>
            <tr><td className="muted">FPL data as of</td><td>{when(snapTime(fc.snapshot_utc))}</td></tr>
            {fc.availability?.flags_refresh && <tr><td className="muted">Injury flags as of</td><td>{when(snapTime(fc.availability.flags_snapshot_utc))} · {fc.availability.flags_refresh.changed_players} players' flags or news changed since the forecast</td></tr>}
            <tr><td className="muted">Gameweeks</td><td>{fc.gameweeks[0]}–{fc.gameweeks[fc.gameweeks.length - 1]}</td></tr>
            <tr><td className="muted">Model</td><td>fitted on seasons before {fc.model.season} · code {fc.model.code_commit} · data {fc.model.train_hash.slice(0, 8)}</td></tr>
            <tr><td className="muted">Quality gates</td><td>{fc.gates.filter((g) => g.pass).length} of {fc.gates.length} passed</td></tr>
          </tbody>
        </table>
        <details style={{ marginTop: 8 }}>
          <summary className="muted" style={{ cursor: "pointer" }}>Show the gates</summary>
          <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: 12.5 }}>
            {fc.gates.map((g) => <li key={g.name} style={{ color: g.pass ? undefined : "var(--bad)" }}>{g.pass ? "✓" : "✗"} {g.name.replace(/^G\d /, "")}</li>)}
          </ul>
        </details>
      </section>

      <Notes>
        <li>Nothing here is back-filled or re-run: each forecast is locked before its deadline. Gameweeks without a locked forecast
          (GW10, GW13, GW14) are missing, not skipped.</li>
        <li><b>Starters</b> are players who started every fixture of the gameweek, because xP is the expected score of a starter. Double
          gameweeks are summed. FPL's projection also prices in the chance of not playing; restricting to starters removes most of
          that difference, but not all of it.</li>
        <li><b>Every player</b> (from the forecasts that carry it): every registered player, played or not (0 points if not), scored with
          P(start) × xP if he starts + P(sub) × xP if he comes on. This is the like-for-like comparison with FPL.</li>
        <li><b>FPL, same moment:</b> FPL's projected points (ep_next) from the very snapshot the forecast was built from, the same
          information. <b>FPL at the deadline:</b> FPL's last projection before the deadline, which has seen later team news; a tougher test.</li>
        <li>Form-guide results compare the two methods at the precision shown; equal values count as drawn.</li>
      </Notes>
    </div>
  );
}

/** Small multiple: one row per gameweek, this model (filled) against the benchmark (hollow), joined by a line; the overall at the foot. */
function PairDots({ m, rows, all, bench }: { m: (typeof METRICS)[number]; rows: Row[]; all: { model: TrackMetrics; fpl: TrackMetrics }; bench: string }) {
  const [tip, setTip] = useState<{ x: number; y: number; body: ReactNode } | null>(null);
  const items = [...rows.map((r) => ({ label: `GW${r.gw}`, a: r.model[m.k], b: r.fpl[m.k], total: false })), { label: "All", a: all.model[m.k], b: all.fpl[m.k], total: true }];
  const vals = items.flatMap((x) => [x.a, x.b]).concat(m.better === "one" ? [1] : []);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.12 || 0.1; lo -= pad; hi += pad;
  const W = 340, RH = 24, M = { l: 40, r: 12, t: 8, b: 26 }, H = M.t + items.length * RH + 8 + M.b;
  const sx = (v: number) => M.l + ((v - lo) / (hi - lo)) * (W - M.l - M.r);
  const y = (i: number) => M.t + i * RH + RH / 2 + (items[i].total ? 8 : 0);
  const tk = [lo + pad, (lo + hi) / 2, hi - pad];
  return (
    <figure className="sm">
      <figcaption><b>{m.title}</b><span>{m.sub}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }} role="img" aria-label={`${m.title}: this model against ${bench} by gameweek`}>
        {tk.map((v, i) => <g key={i}><line x1={sx(v)} x2={sx(v)} y1={M.t} y2={H - M.b} stroke="var(--line)" />
          <text x={sx(v)} y={H - 8} textAnchor="middle">{v.toFixed(m.dp)}</text></g>)}
        {m.better === "one" && <g><line x1={sx(1)} x2={sx(1)} y1={M.t - 4} y2={H - M.b} stroke="var(--text)" strokeDasharray="3 3" /></g>}
        <line x1={M.l} x2={W - M.r} y1={y(items.length - 1) - RH / 2 - 2} y2={y(items.length - 1) - RH / 2 - 2} stroke="var(--line-strong)" />
        {items.map((it, i) => {
          const win = verdict(m, it.a, it.b) === "W";
          return (
            <g key={it.label} onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, body: <><b>{it.label}</b><br />this model {it.a.toFixed(m.dp)} · {bench} {it.b.toFixed(m.dp)}</> })} onMouseLeave={() => setTip(null)}>
              <rect x={0} y={y(i) - RH / 2} width={W} height={RH} fill="transparent" />
              <text x={M.l - 8} y={y(i) + 4} textAnchor="end" style={{ fontWeight: it.total ? 700 : 500, fill: it.total ? "var(--text)" : undefined }}>{it.label}</text>
              <line x1={sx(it.a)} x2={sx(it.b)} y1={y(i)} y2={y(i)} stroke={win ? "var(--accent)" : "var(--faint)"} strokeOpacity={win ? 0.45 : 0.6} strokeWidth={it.total ? 4 : 3} />
              <circle cx={sx(it.b)} cy={y(i)} r={it.total ? 6 : 5} fill="var(--bg)" stroke="var(--faint)" strokeWidth={1.75} />
              <circle cx={sx(it.a)} cy={y(i)} r={it.total ? 6 : 5} fill="var(--accent)" />
            </g>
          );
        })}
      </svg>
      {tip && <Tooltip x={tip.x} y={tip.y}>{tip.body}</Tooltip>}
    </figure>
  );
}

function Compare({ rows }: { rows: [string, TrackMetrics, boolean][] }) {
  const best = Object.fromEntries(COLS.map(([k]) => {
    const vals = rows.map((r) => r[1][k]);
    if (k === "bias") return [k, Math.min(...vals.map(Math.abs))];
    if (k === "ratio") return [k, Math.min(...vals.map((v) => Math.abs(v - 1)))];
    return [k, k === "mae" || k === "rmse" ? Math.min(...vals) : Math.max(...vals)];
  }));
  const isBest = (k: keyof TrackMetrics, v: number) => (k === "bias" ? Math.abs(v) === best[k] : k === "ratio" ? Math.abs(v - 1) === best[k] : v === best[k]);
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="plain">
        <thead><tr><th>Method</th>{COLS.map(([k, l, t]) => <th key={k} className="r" title={t}>{l}</th>)}</tr></thead>
        <tbody>{rows.map(([name, m, ours]) => (
          <tr key={name} className={ours ? "ours" : ""}><td>{name}</td>
            {COLS.map(([k, , , dp]) => <td key={k} className="r" style={{ color: isBest(k, m[k]) ? "var(--accent)" : undefined, fontWeight: isBest(k, m[k]) ? 700 : undefined }}>{m[k]?.toFixed(dp)}</td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
