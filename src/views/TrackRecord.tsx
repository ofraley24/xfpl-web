// The live track record: one chart and one table. Every player, played or not, our last forecast before the deadline against
// FPL's last projection: the like-for-like comparison, and the harder of the two FPL figures. track_record.json also holds
// starters only and FPL's figure at the moment our forecast was made; the site does not show them.
import { useApp, useStored } from "../data";
import { useJson, useTrack, type TrackMetrics } from "../evidence";
import { gwList, Notes } from "../ui";
import { versionOf } from "../versions";
import BiasPlot, { type BiasSet } from "./BiasPlot";
import { useWidth } from "./StatsCharts";

const METRICS = [
  { k: "mae", label: "Average error", sub: "points per player, lower is better", dp: 2, low: true },
  { k: "rank", label: "Ranking", sub: "rank correlation with actual points, higher is better", dp: 2, low: false },
  { k: "top10", label: "Top ten", sub: "average points of the ten highest forecasts, higher is better", dp: 1, low: false },
] as const;
type Metric = (typeof METRICS)[number];
interface Row { gw: number; model: TrackMetrics; fpl: TrackMetrics }

type Tab = "points" | "goals" | "assists";
export default function TrackRecord() {
  const [stored, setTab] = useStored<Tab>("record:tab", "points");
  const { v: odds } = useJson<OddsRecord>("/data/odds_record.json");   // without the file the page is points only
  const tab = odds?.goals ? stored : "points";
  return (
    <div className="explain">
      {odds?.goals && <div className="seg events" aria-label="What is scored">{([["points", "Points"], ["goals", "Goals"], ["assists", "Assists"]] as [Tab, string][]).map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}</div>}
      {tab === "points" ? <AgainstFpl /> : <AgainstOdds key={tab} r={odds![tab]} what={tab} />}
    </div>
  );
}

function AgainstFpl() {
  const { published: d } = useApp();
  const { v: tr, err } = useTrack();
  const [stored, setKey] = useStored<Metric["k"]>("record:metric", "mae");
  if (err) return <div className="panel">No track record file yet ({err}).</div>;
  if (!tr) return <div className="muted">Loading…</div>;
  const all = tr.full_overall;
  if (!all || !tr.full_gameweeks?.length) return <div className="panel">The first results arrive after gameweek {tr.locked[0]?.gw ?? d.fc.deadline_gw}.</div>;
  const rows: Row[] = tr.full_gameweeks.map((g) => ({ gw: g.gw, model: g.model, fpl: g.fpl_deadline }));
  const m = METRICS.find((x) => x.k === stored) ?? METRICS[0];
  const cells = (x: { model: TrackMetrics; fpl: TrackMetrics }) => METRICS.flatMap((q) => {
    // compared at the precision shown
    const a = x.model[q.k].toFixed(q.dp), b = x.fpl[q.k].toFixed(q.dp), diff = (Number(b) - Number(a)) * (q.low ? 1 : -1);
    return [<td key={`${q.k}m`} className={diff > 0 ? "win" : ""}>{a}</td>, <td key={`${q.k}f`} className={diff < 0 ? "win" : ""}>{b}</td>];
  });
  const have = rows.map((r) => r.gw), missing = Array.from({ length: have[have.length - 1] - have[0] + 1 }, (_, i) => have[0] + i).filter((g) => !have.includes(g));
  return (
    <div>
      <p style={{ fontSize: 18 }}>Our forecast against FPL's own projection, both fixed before the deadline and scored on every player.</p>
      <div className="row" style={{ justifyContent: "space-between", margin: "16px 0 4px" }}>
        <div className="seg" aria-label="Measure">{METRICS.map((x) => <button key={x.k} className={x.k === m.k ? "on" : ""} onClick={() => setKey(x.k)}>{x.label}</button>)}</div>
        <div className="legend" style={{ margin: 0, fontSize: 13 }}><span><i className="dotkey" style={{ background: "var(--accent)" }} />Quantitative FPL</span><span><i className="dotkey" style={{ background: "var(--series-1)" }} />FPL</span></div>
      </div>
      <p className="muted" style={{ fontSize: 13.5, margin: "0 0 6px" }}>{m.sub[0].toUpperCase() + m.sub.slice(1)}</p>
      <Lines rows={rows} m={m} />
      <div style={{ overflowX: "auto", marginTop: 22 }}>
        <table className="plain record">
          <thead>
            <tr><th className="grp" />{METRICS.map((q) => <th key={q.k} className="grp" colSpan={2} title={q.sub}>{q.label}</th>)}</tr>
            <tr><th>Gameweek</th>{METRICS.flatMap((q) => [<th key={`${q.k}m`}>Ours</th>, <th key={`${q.k}f`}>FPL</th>])}</tr>
          </thead>
          <tbody>
            {rows.map((r) => <tr key={r.gw}><td>GW{r.gw}{versionOf(r.gw) > 1 && <span className="faint"> v{versionOf(r.gw)}</span>}</td>{cells(r)}</tr>)}
            <tr className="all"><td>All</td>{cells({ model: all.model, fpl: all.fpl_deadline })}</tr>
          </tbody>
        </table>
      </div>
      <Notes>
        <li>{all.n.toLocaleString("en-GB")} player-gameweeks. Players who did not play count as 0 points.</li>
        {missing.length > 0 && <li>No forecast was made before the {gwList(missing)} deadlines.</li>}
      </Notes>
    </div>
  );
}

function Lines({ rows, m }: { rows: Row[]; m: Metric }) {
  const [ref, W] = useWidth();
  const H = W < 560 ? 220 : 280, M = { l: 38, r: 34, t: 14, b: 28 }, g0 = rows[0].gw, g1 = Math.max(g0 + 1, rows[rows.length - 1].gw);
  const vals = rows.flatMap((r) => [r.model[m.k], r.fpl[m.k]]), pad = 0.12 * (Math.max(...vals) - Math.min(...vals) || 1), lo = Math.min(...vals) - pad, hi = Math.max(...vals) + pad;
  const sx = (g: number) => M.l + 8 + ((g - g0) / (g1 - g0)) * (W - M.l - M.r - 8), sy = (v: number) => H - M.b - ((v - lo) / (hi - lo)) * (H - M.t - M.b);
  const last = rows[rows.length - 1], ends = [sy(last.model[m.k]), sy(last.fpl[m.k])], gap = Math.abs(ends[0] - ends[1]) < 14 ? (14 - Math.abs(ends[0] - ends[1])) / 2 : 0;
  return (
    <div ref={ref}>
      <svg width={W} height={H} role="img" aria-label={`${m.label} by gameweek, ours and FPL's`} style={{ display: "block" }}>
        {[0, 1, 2, 3].map((i) => { const v = lo + pad + (i / 3) * (hi - lo - 2 * pad); return <g key={i}><line x1={M.l} x2={W - M.r} y1={sy(v)} y2={sy(v)} stroke="var(--line)" /><text x={M.l - 6} y={sy(v) + 4} textAnchor="end">{v.toFixed(m.dp)}</text></g>; })}
        {rows.map((r) => <text key={r.gw} x={sx(r.gw)} y={H - 8} textAnchor="middle">{W < 560 ? r.gw : `GW${r.gw}`}</text>)}
        {(["fpl", "model"] as const).map((k) => {
          const c = k === "model" ? "var(--accent)" : "var(--series-1)", mine = sy(last[k][m.k]), other = sy(last[k === "model" ? "fpl" : "model"][m.k]);
          return (
            <g key={k}>
              {rows.slice(1).map((r, i) => <line key={r.gw} x1={sx(rows[i].gw)} y1={sy(rows[i][k][m.k])} x2={sx(r.gw)} y2={sy(r[k][m.k])} stroke={c} strokeWidth={2.2} strokeDasharray={r.gw - rows[i].gw > 1 ? "3 5" : undefined} opacity={r.gw - rows[i].gw > 1 ? 0.6 : 1} />)}
              {rows.map((r) => <g key={r.gw}><title>{`GW${r.gw}: ours ${r.model[m.k].toFixed(m.dp)}, FPL ${r.fpl[m.k].toFixed(m.dp)}`}</title><circle cx={sx(r.gw)} cy={sy(r[k][m.k])} r={12} fill="transparent" /><circle cx={sx(r.gw)} cy={sy(r[k][m.k])} r={4.5} fill={c} /></g>)}
              <text x={sx(last.gw) + 9} y={mine + 4 + (mine < other || (mine === other && k === "model") ? -gap : gap)} style={{ fill: c, fontWeight: 650 }}>{last[k][m.k].toFixed(m.dp)}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------- goals and assists against the betting odds
// odds_record.json: xFPL/analysis/113_odds_record.py. Starters only, because the odds are for a player who starts.
interface Side { expected: number; error: number }
interface OddsLine { n: number; actual: number; model: Side; odds: Side }
interface OddsSet { bias?: BiasSet; gameweeks: (OddsLine & { gw: number })[]; overall: OddsLine & { diff: number; diff95: [number, number] } }
interface OddsRecord { goals: OddsSet; assists: OddsSet }

function AgainstOdds({ r, what }: { r: OddsSet; what: "goals" | "assists" }) {
  const [stored, setBy] = useStored<"gw" | "p">("record:by", "gw"), by = r.bias ? stored : "gw";
  const o = r.overall, [lo, hi] = o.diff95, level = lo < 0 && hi > 0;
  const cells = (x: OddsLine) => {
    const a = x.model.error.toFixed(3), b = x.odds.error.toFixed(3);
    return <><td>{x.model.expected.toFixed(1)}</td><td>{x.odds.expected.toFixed(1)}</td><td>{x.actual}</td><td className={a < b ? "win" : ""}>{a}</td><td className={b < a ? "win" : ""}>{b}</td></>;
  };
  return (
    <div>
      <p style={{ fontSize: 18 }}>{what === "goals" ? "Our chance of scoring" : "Our chance of an assist"} against the betting odds, for players who started. {level ? "So far the two are level." : o.diff < 0 ? "So far ours is more accurate." : "So far the odds are more accurate."}</p>
      {r.bias && <div className="seg" aria-label="Chart" style={{ marginTop: 14 }}>{([["gw", "By gameweek"], ["p", "By probability"]] as const).map(([k, l]) => <button key={k} className={by === k ? "on" : ""} onClick={() => setBy(k)}>{l}</button>)}</div>}
      <p className="muted" style={{ fontSize: 13.5, margin: "8px 0 6px" }}>{by === "gw" ? "Which was more accurate (difference in error)" : `Actual ÷ expected ${what === "goals" ? "scorers" : "assisters"}, by forecast chance, with 95% intervals`}</p>
      {by === "gw" ? <Diff rows={r.gameweeks} /> : <BiasPlot set={r.bias!} what={what === "goals" ? "scoring" : "an assist"} />}
      <div style={{ overflowX: "auto", marginTop: 22 }}>
        <table className="plain record odds">
          <thead>
            <tr><th className="grp" /><th className="grp" colSpan={3}>{what === "goals" ? "Scorers" : "Assisters"}</th><th className="grp" colSpan={2} title="Log loss, lower is better">Error</th></tr>
            <tr><th>Gameweek</th><th>Ours</th><th>Odds</th><th>Actual</th><th>Ours</th><th>Odds</th></tr>
          </thead>
          <tbody>
            {r.gameweeks.map((g) => <tr key={g.gw}><td>GW{g.gw}{versionOf(g.gw) > 1 && <span className="faint"> v{versionOf(g.gw)}</span>}</td>{cells(g)}</tr>)}
            <tr className="all"><td>All</td>{cells(o)}</tr>
          </tbody>
        </table>
      </div>
      <Notes>
        <li>{o.n.toLocaleString("en-GB")} outfield starts with a price. {what === "goals" ? "Scorers" : "Assisters"} are players with at least one; the first two columns are the number expected.</li>
        <li>Error is log loss, lower is better. The difference so far is {o.diff > 0 ? "+" : ""}{o.diff.toFixed(4)} (95% interval {lo.toFixed(4)} to {hi.toFixed(4)}; below zero favours us).</li>
        <li>Odds are the average of the available bookmakers, about a day before the deadline, with their margin removed.{what === "assists" ? " Bookmakers may credit assists differently from FPL." : ""}</li>
      </Notes>
    </div>
  );
}

function Diff({ rows }: { rows: OddsSet["gameweeks"] }) {
  const [ref, W] = useWidth();
  const H = 220, M = { l: 4, r: 4, t: 26, b: 28 }, v = rows.map((r) => r.odds.error - r.model.error), top = Math.max(0.005, ...v.map(Math.abs)) * 1.25;
  const mid = (M.t + H - M.b) / 2, half = (H - M.t - M.b) / 2, step = (W - M.l - M.r) / rows.length, w = Math.min(56, step * 0.55);
  return (
    <div ref={ref}>
      <svg width={W} height={H} role="img" aria-label="Difference in error by gameweek: above the line ours was more accurate, below it the odds" style={{ display: "block" }}>
        <text x={M.l} y={14} style={{ fill: "var(--accent)", fontWeight: 650 }}>↑ Ours more accurate</text>
        <text x={M.l} y={H - M.b + 2} style={{ fill: "var(--series-1)", fontWeight: 650 }}>↓ Odds more accurate</text>
        {rows.map((r, i) => {
          const x = M.l + step * (i + 0.5), h = (Math.abs(v[i]) / top) * half, up = v[i] >= 0;
          return (
            <g key={r.gw}><title>{`GW${r.gw}: error ${r.model.error.toFixed(3)} ours, ${r.odds.error.toFixed(3)} odds`}</title>
              <rect x={x - w / 2} y={up ? mid - h : mid} width={w} height={Math.max(1, h)} fill={up ? "var(--accent)" : "var(--series-1)"} />
              <text x={x} y={up ? mid - h - 6 : mid + h + 14} textAnchor="middle">{Math.abs(v[i]).toFixed(3)}</text>
              <text x={x} y={H - 6} textAnchor="middle">{W < 560 ? r.gw : `GW${r.gw}`}</text></g>
          );
        })}
        <line x1={M.l} x2={W - M.r} y1={mid} y2={mid} stroke="var(--line-strong)" />
      </svg>
    </div>
  );
}
