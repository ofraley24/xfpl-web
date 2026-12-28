// "Testing": the evidence. One switch chooses the test set; full tables and secondary figures are folded away.
// Numbers come from evidence.json, except the version comparison (docs/MODEL_V4_RESULTS.md, 167 past gameweeks).
import { useEffect, useState, type ReactNode } from "react";
import { linkTo } from "../App";
import { HorizonChart, PitChart, RatioChart, ReliabilityChart, ratioOf } from "../charts";
import { useStored } from "../data";
import BiasPlot, { type BiasSet } from "./BiasPlot";
import { useEvidence, useJson, type Acc, type AvailabilityEvidence, type EvidenceSet, type FullEvidence } from "../evidence";

const pct = (x: number, d = 0) => `${(100 * x).toFixed(d)}%`;
const COLOR = { dev: "var(--series-1)", sealed: "var(--series-2)", live: "var(--series-3)" } as const;
type SetKey = keyof typeof COLOR;
const KEYS: SetKey[] = ["dev", "sealed", "live"];
const RMSE = [["Version 1", 2.964], ["Version 2", 2.953], ["Version 4", 2.917]] as const;

const More = ({ title, children }: { title: string; children: ReactNode }) => <details className="maths"><summary>{title}</summary>{children}</details>;
const Q = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => <section className="step"><h3 id={id}>{title}</h3>{children}</section>;

type Counted = BiasSet & { n: number };
interface EventBias { seasons: string[]; goals: Counted; assists: Counted }

export default function Testing() {
  const { v: ev, err } = useEvidence();
  const { v: bias } = useJson<EventBias>("/data/goal_bias.json");   // the section is left out without the file
  const [event, setEvent] = useState<"goals" | "assists">("goals");
  const [stored, setKey] = useStored<SetKey>("testing:set", "dev");
  const [ready, setReady] = useState(false);
  useEffect(() => { if (ev) setReady(true); }, [ev]);
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (ready && id) setTimeout(() => document.getElementById(id)?.scrollIntoView(), 80);
  }, [ready]);
  if (err) return <div className="panel">The evidence file is missing ({err}).</div>;
  if (!ev) return <div className="muted">Loading…</div>;
  const key: SetKey = KEYS.includes(stored) ? stored : "dev", s = ev.sets[key], { dev, live } = ev.sets;
  const last = live.rounds?.length ? Math.max(...live.rounds) : null;
  const NAME: Record<SetKey, string> = { dev: "2019-20 to 2024-25", sealed: "2025-26", live: `2026-27${last ? ` to GW${last}` : ""}` };
  const seasons = KEYS.flatMap((k) => (ev.sets[k].by_season ?? []).map((x) => ({ ...x, set: k })));
  const m = s.accuracy.model, b = s.accuracy.pps5;
  const seg = <div className="seg" aria-label="Test set">{KEYS.map((k) => <button key={k} className={k === key ? "on" : ""} onClick={() => setKey(k)}>{NAME[k]}</button>)}</div>;
  return (
    <article className="explain">
      <p style={{ fontSize: 18 }}>Each season is forecast by a model fitted only on earlier seasons. Results are for version 1 unless stated.</p>
      {seg}
      <p className="muted" style={{ fontSize: 13.5, marginTop: 8 }}>{s.starts.toLocaleString("en-GB")} starts. {key === "dev" ? "Used to design the model." : key === "sealed" ? "Held out while the model was built." : "Scored as gameweeks finish, without refitting."}</p>

      <Q id="results" title="Accuracy">
        <p>Rank correlation with actual points is {(m.rank / b.rank).toFixed(1)} times that of a player's average over the last five starts, and the typical error (RMSE) is {pct(1 - m.rmse / b.rmse)} lower.</p>
        <div className="halves">
          <Bars title="Ranking" sub="rank correlation with actual points" get={(a) => a.rank} s={s} dp={2} />
          <Bars title="Top ten" sub="average points of each gameweek's ten highest forecasts" get={(a) => a.top10} s={s} dp={1} />
        </div>
        <More title="All accuracy figures"><AccuracyTable sets={KEYS.map((k) => [NAME[k], ev.sets[k]])} /></More>
      </Q>

      <Q id="calibration" title="Calibration">
        <p>Actual points were {pct(s.high_end.all.ratio, 1)} of predicted points.</p>
        <div className="halves">
          <figure><ReliabilityChart sets={[{ key, label: NAME[key], data: s.reliability, color: COLOR[key] }]} />
            <figcaption>Starts in 25 groups by predicted points, with 95% intervals.</figcaption></figure>
          <figure><RatioChart lo={0.8} hi={1.2} rows={(["top15", "top30", "top45", "all"] as const).map((k) => ({
            label: k === "all" ? "All starters" : `Top ${k.slice(3)}`, series: [{ name: NAME[key], color: COLOR[key], ...ratioOf(s.high_end[k]) }] }))} />
            <figcaption>Actual ÷ predicted for each gameweek's highest forecasts, with 95% intervals.</figcaption></figure>
        </div>
        <More title="By season and by type of points">
          <div className="halves">
            {seasons.length > 0 && <figure><RatioChart lo={0.8} hi={1.2} rows={seasons.map((x) => ({ label: x.season, series: [{ name: NAME[x.set], color: COLOR[x.set], ...ratioOf(x.top30) }] }))} />
              <figcaption>Each gameweek's top 30, season by season.</figcaption></figure>}
            <figure><RatioChart lo={0.85} hi={1.15} rows={s.components.map((c) => ({ label: c.name, series: [{ name: NAME[key], color: COLOR[key], r: c.ratio }] }))} />
              <figcaption>Actual ÷ predicted for each way of scoring.</figcaption></figure>
          </div>
          <p>Intervals resample players and matches together.</p>
        </More>
      </Q>

      {bias?.assists && (
        <Q id="goals" title="Goals and assists">
          <p>Actual ÷ expected {event === "goals" ? "scorers" : "assisters"}, by forecast chance. Above 1, more than forecast; below 1, fewer.</p>
          <div className="seg" aria-label="Event">{(["goals", "assists"] as const).map((k) => <button key={k} className={k === event ? "on" : ""} onClick={() => setEvent(k)}>{k === "goals" ? "Goals" : "Assists"}</button>)}</div>
          <BiasPlot set={bias[event]} what={event === "goals" ? "scoring" : "an assist"} />
          <p className="muted" style={{ fontSize: 13.5 }}>{bias[event].n.toLocaleString("en-GB")} outfield starts with a price in {bias.seasons.join(" and ")}, forecast by version 2, with 95% intervals. The odds' margin is fitted on the other season.</p>
        </Q>
      )}

      <Q id="ranges" title="Prediction ranges">
        <p>The 80% range contained {pct(s.pit.c80)} of results and the 50% range {pct(s.pit.c50)}.</p>
        <figure style={{ maxWidth: 560 }}><PitChart hist={s.pit.hist} color={COLOR[key]} />
          <figcaption>Where actual scores fell within their forecast distribution. A flat histogram means the spread is right.</figcaption></figure>
      </Q>

      <Q id="ahead" title="Forecast horizon">
        <p>For players who start, accuracy barely falls from one to eight gameweeks ahead (2019-20 to 2025-26).</p>
        <div className="halves">
          <figure><HorizonChart pts={ev.horizon.map((x) => ({ h: x.h, v: x.mae }))} label="Average error by gameweeks ahead" fmt={(v) => v.toFixed(3)} domain={[2.2, 2.3]} /><figcaption>Average error, points.</figcaption></figure>
          <figure><HorizonChart pts={ev.horizon.map((x) => ({ h: x.h, v: x.rank }))} label="Rank correlation by gameweeks ahead" fmt={(v) => v.toFixed(3)} domain={[0.25, 0.35]} /><figcaption>Rank correlation.</figcaption></figure>
        </div>
        <More title="Totals over several gameweeks">
          <p>Bias stayed within ±0.04 points at every horizon. Bell-curve ranges for multi-gameweek totals did not match the results, so the site shows those totals without a range.</p>
        </More>
      </Q>

      {ev.availability && ev.full && <WhoPlays a={ev.availability} f={ev.full} />}

      <Q id="versions" title="Model versions">
        <p>All versions on the same 167 gameweeks, 2021-22 to 2025-26. Most of the gain comes from predicting who plays.</p>
        <table className="plain" style={{ maxWidth: 520 }}>
          <thead><tr><th></th><th className="r">Typical error (RMSE)</th><th className="r">Against version 1</th></tr></thead>
          <tbody>{RMSE.map(([n, v]) => <tr key={n}><td><b>{n}</b></td><td className="r">{v.toFixed(3)}</td><td className="r">{v === RMSE[0][1] ? "–" : `−${(100 * (1 - v / RMSE[0][1])).toFixed(1)}%`}</td></tr>)}</tbody>
        </table>
        <More title="How versions are compared">
          <p>Pass rules are written before each test and 2025-26 is scored after the design is frozen. Versions 2 and 4 passed. Part of these 167 gameweeks was also used to design them. Version 4's figure is for its final run, hours before the deadline.</p>
        </More>
      </Q>

      <Q id="testing" title="Data leakage">
        <p>An audit rebuilds random forecasts using only records dated before the deadline and checks that they match exactly. All 15 tests pass.</p>
        <More title="Findings during development">
          <ul>
            <li>Two leaks were found and removed: a double gameweek's first match informing its second, and matches kicking off together informing each other.</li>
            <li>Prices and ownership come from the previous gameweek, because the current ones can be recorded after the deadline.</li>
            <li>The scoring rules reproduce FPL's official totals in all {dev.starts.toLocaleString("en-GB")} development rows.</li>
            <li>Five ideas were tested and rejected: shorter memory for talent, a clean-sheet drift correction, a joint match simulation, a regression on the bonus system, and bonus rules by season.</li>
          </ul>
        </More>
        <div id="benchmark" />
        <More title="Comparison with FPL's archived projections">
          <p>FPL's archived expected points were recorded after the matches, so they can't be used. The <a {...linkTo("record")}>track record</a> uses projections saved before each deadline, from gameweek 7 of 2026-27.</p>
        </More>
      </Q>
    </article>
  );
}

const METHODS = [["The model", "model"], ["Points per start, last 5", "pps5"], ["Form, last 5 matches", "form5"]] as const;
function Bars({ title, sub, get, s, dp }: { title: string; sub: string; get: (a: Acc) => number; s: EvidenceSet; dp: number }) {
  const top = Math.max(...METHODS.map(([, k]) => get(s.accuracy[k])));
  return (
    <div><h4>{title}</h4><p className="muted" style={{ fontSize: 13, margin: "0 0 8px" }}>{sub}</p>
      <div className="srcs">{METHODS.map(([n, k]) => { const v = get(s.accuracy[k]); return [<span key={`${k}n`}>{n}</span>,
        <i key={k} style={{ width: `${Math.max(1, (100 * v) / top)}%`, height: 14, background: k === "model" ? "var(--accent)" : "var(--faint)" }} />, <b key={`${k}v`} className="num">{v.toFixed(dp)}</b>]; })}</div></div>
  );
}

function AccuracyTable({ sets }: { sets: [string, EvidenceSet][] }) {
  return (
    <div style={{ overflowX: "auto", marginBottom: 12 }}><table className="plain">
      <thead><tr><th>Test set</th><th>Method</th><th className="r">RMSE ↓</th><th className="r">Rank correlation ↑</th><th className="r">Top 10 points ↑</th></tr></thead>
      <tbody>{sets.flatMap(([name, s]) => METHODS.map(([n, k], i) => (
        <tr key={name + k} className={k === "model" ? "ours" : ""}><td>{i === 0 ? name : ""}</td><td>{n}</td>
          <td className="r">{s.accuracy[k].rmse.toFixed(3)}</td><td className="r">{s.accuracy[k].rank.toFixed(3)}</td><td className="r">{s.accuracy[k].top10.toFixed(2)}</td></tr>)))}</tbody>
    </table></div>
  );
}

function WhoPlays({ a, f }: { a: AvailabilityEvidence; f: FullEvidence }) {
  const gain = a.seasons.map((s) => 1 - s.ll_model / s.ll_base);
  return (
    <Q id="plays" title="Playing time">
      <p>Predicted chances of starting and of coming on match how often they happen, {pct(Math.min(...gain))}–{pct(Math.max(...gain))} better (log loss) than a player's recent share of starts.</p>
      <figure><ReliabilityChart axis={{ x: "predicted chance", y: "how often it happened", unit: "player-fixtures", digits: 3, lo: 0, hi: 1, square: true }}
        sets={[{ key: "start", label: "Starts", data: a.rel_start, color: "var(--series-1)" }, { key: "sub", label: "Comes on", data: a.rel_sub, color: "var(--series-2)" }]} />
        <figcaption>{a.rows.toLocaleString("en-GB")} player-fixtures, 2019-20 to 2024-25, in ten groups.</figcaption></figure>
      <More title="Points for every player, not only starters">
        <p>Weighting points by the chance of playing, actual points were {pct(f.overall.ratio, 1)} of predicted over {f.rows.toLocaleString("en-GB")} player-fixtures,
          and the 80% range contained {pct(f.pit.c80)}. These backtests have no injury flags, because FPL keeps no history of them.</p>
        <div className="halves">
          <figure><RatioChart lo={0.8} hi={1.2} rows={[...f.by_season.map((s) => ({ label: s.season, r: s })), ...f.by_position.map((s) => ({ label: s.pos, r: s }))].map((x) => ({ label: x.label, series: [{ name: "Every player", color: "var(--series-1)", ...ratioOf(x.r) }] }))} />
            <figcaption>Actual ÷ predicted, by season and position.</figcaption></figure>
          <table className="plain"><thead><tr><th>Every player</th><th className="r">Model</th><th className="r">Form</th></tr></thead><tbody>
            {([["RMSE ↓", "rmse", 3], ["Rank correlation ↑", "rank", 3], ["Top 10 points ↑", "top10", 2]] as const).map(([n, k, dp]) =>
              <tr key={k}><td>{n}</td><td className="r"><b>{f.accuracy.model[k].toFixed(dp)}</b></td><td className="r">{f.accuracy.form5[k].toFixed(dp)}</td></tr>)}
          </tbody></table>
        </div>
      </More>
    </Q>
  );
}
