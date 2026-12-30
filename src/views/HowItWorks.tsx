// "How it works": one short section per part of the model, with something to try where it helps.
// The maths of each part is folded away underneath. Results live on the testing page.
import katex from "katex";
import "katex/dist/katex.min.css";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { linkTo } from "../App";
import { useApp } from "../data";
import { poisson, strengths } from "../strengths";
import type { Player, PlayerFixture } from "../types";
import { PlayerSearch, tint } from "../ui";
import { VERSIONS } from "../versions";
import SameXp from "./SameXp";
import { useWidth } from "./StatsCharts";

const Eq = ({ tex }: { tex: string }) => {
  const html = useMemo(() => katex.renderToString(tex, { displayMode: true, throwOnError: false }), [tex]);
  return <div className="eq" dangerouslySetInnerHTML={{ __html: html }} />;
};
const pct = (x: number, d = 0) => `${(100 * x).toFixed(d)}%`;
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Slider({ label, value, show, min, max, step, onChange }: { label: string; value: number; show: string; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return <label className="slider"><span>{label}</span><b>{show}</b>
    <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={show} onChange={(e) => onChange(Number(e.target.value))} /></label>;
}
const Maths = ({ children, title = "The maths" }: { children: ReactNode; title?: string }) => <details className="maths"><summary>{title}</summary>{children}</details>;
function Step({ n, id, title, children }: { n: number; id: string; title: string; children: ReactNode }) {
  return <section className="step"><h3 id={id}><span className="no">{n}</span>{title}</h3>{children}</section>;
}

export default function HowItWorks() {
  useEffect(() => {
    const id = window.location.hash.slice(1);   // #team-strength and the like
    if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView(), 80);
  }, []);
  return (
    <article className="explain">
      <p style={{ fontSize: 18 }}>Every forecast combines four parts: team strength, player talent, playing time and a model for each way of scoring. Simulating the match from these gives the chance of every points total.</p>
      <TeamStep />
      <TalentStep />
      <PlaysStep />
      <EventsStep />
      <DistributionStep />
      <Versions />
    </article>
  );
}

// ---------------------------------------------------------------- 1. teams
const pois = (rate: number, k: number) => { let p = Math.exp(-rate); for (let i = 1; i <= k; i++) p *= rate / i; return p; };

function TeamStep() {
  const { published: d } = useApp();
  const S = useMemo(() => strengths(d.fc.fixtures), [d]);
  const first = d.fc.fixtures.reduce((a, f) => (f.gw === d.fc.deadline_gw && f.xg_home + f.xg_away > a.xg_home + a.xg_away ? f : a));   // open on the liveliest match of the gameweek
  const [home, setHome] = useState(first.home), [away, setAway] = useState(first.away), [neutral, setNeutral] = useState(false);
  const [adj, setAdj] = useState<Record<string, number>>({});   // sliders moved away from the real strengths
  const val = (side: "h" | "a", k: "att" | "def") => adj[side + k] ?? S[k].get(side === "h" ? home : away) ?? 0;
  const edge = neutral ? S.home / 2 : 0;
  const lh = Math.exp(S.level + S.home - edge + val("h", "att") - val("a", "def")), la = Math.exp(S.level + edge + val("a", "att") - val("h", "def"));
  let win = 0, draw = 0;
  for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { const p = pois(lh, i) * pois(la, j); if (i > j) win += p; else if (i === j) draw += p; }
  const cells = [0, 1, 2, 3, 4, 5], best = Math.max(...cells.flatMap((i) => cells.map((j) => pois(lh, i) * pois(la, j))));
  const name = (id: number) => d.teams.get(id)?.name ?? "";
  const teams = [...d.teams.values()].filter((t) => S.att.has(t.id)).sort((a, b) => a.name.localeCompare(b.name));
  const card = (side: "h" | "a") => {
    const id = side === "h" ? home : away, a = val(side, "att"), f = val(side, "def");
    const move = (k: "att" | "def") => (v: number) => setAdj((o) => ({ ...o, [side + k]: v }));
    const vs = (r: number, up: string, down: string) => (Math.abs(r - 1) < 0.005 ? "average" : `${Math.abs(100 * (r - 1)).toFixed(0)}% ${r > 1 ? up : down}`);
    return (
      <div style={{ marginBottom: 14 }}>
        <select value={id} aria-label={side === "h" ? "Home team" : "Away team"} style={{ width: "100%", marginBottom: 8 }} onChange={(e) => {
          (side === "h" ? setHome : setAway)(Number(e.target.value)); setAdj((o) => { const c = { ...o }; delete c[side + "att"]; delete c[side + "def"]; return c; });
        }}>{teams.map((t) => <option key={t.id} value={t.id} disabled={t.id === (side === "h" ? away : home)}>{t.name}{side === "h" ? " (home)" : " (away)"}</option>)}</select>
        <Slider label="Attack scores" value={a} show={vs(Math.exp(a), "more", "fewer")} min={-0.8} max={0.8} step={0.01} onChange={move("att")} />
        <Slider label="Defence concedes" value={f} show={vs(Math.exp(-f), "more", "fewer")} min={-0.8} max={0.8} step={0.01} onChange={move("def")} />
      </div>
    );
  };
  return (
    <Step n={1} id="team-strength" title="Team strength">
      <p>Each team has an attack and a defence rating, updated after every match from xG and goals. The ratings and home advantage give each side's expected goals.</p>
      <div className="cols">
        <div>{card("h")}{card("a")}
          <label className="row" style={{ gap: 6, fontSize: 13.5 }}><input type="checkbox" checked={neutral} onChange={(e) => setNeutral(e.target.checked)} /> neutral ground</label>
          {Object.keys(adj).length > 0 && <button className="btn small" style={{ marginTop: 12 }} onClick={() => setAdj({})}>Back to the real ratings</button>}</div>
        <div>
          <div className="row" style={{ gap: 26, alignItems: "flex-end", marginBottom: 14 }}>
            <div><div className="big">{lh.toFixed(2)}</div><span className="muted">{name(home)} expected goals</span></div>
            <div><div className="big">{la.toFixed(2)}</div><span className="muted">{name(away)} expected goals</span></div>
          </div>
          <div className="wdl" aria-label="Chance of each result">
            <span style={{ flex: `${win} 0 0`, background: "var(--series-1)", color: "var(--bg)" }}>{pct(win)} home</span>
            <span style={{ flex: `${draw} 0 0`, background: "var(--panel-2)" }}>{pct(draw)} draw</span>
            <span style={{ flex: `${1 - win - draw} 0 0`, background: "var(--series-2)", color: "var(--bg)" }}>{pct(1 - win - draw)} away</span>
          </div>
          <h4 style={{ marginTop: 18 }}>Chance of each score</h4>
          <div className="scoregrid" style={{ maxWidth: 440 }} role="img" aria-label="Chance of each scoreline">
            <span className="ax" />{cells.map((j) => <span key={j} className="ax">{j}</span>)}
            {cells.map((i) => [<span key={`r${i}`} className="ax">{i}</span>, ...cells.map((j) => { const q = pois(lh, i) * pois(la, j); return <span key={`${i}${j}`} style={tint(q / best)}>{(100 * q).toFixed(0)}</span>; })])}
          </div>
          <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>%, {name(home)} down the side, {name(away)} along the top. Clean sheets: {name(home)} {pct(Math.exp(-la))}, {name(away)} {pct(Math.exp(-lh))}.</p>
        </div>
      </div>
      <Maths>
        <Eq tex={String.raw`\log \lambda_{\text{home}} = c + h + \frac{a_{\text{home}} - d_{\text{away}}}{\sigma}, \qquad \log \mu_{\text{away}} = c + \frac{a_{\text{away}} - d_{\text{home}}}{\sigma}`} />
        <p>Ratings start in 2014 and cover six leagues. After a match they move in proportion to the surprise, measured on a blend of non-penalty xG and goals. Three terms are learned as matches are played: home advantage
          behind closed doors (it roughly halved during COVID), and slow drifts in each league's scoring and home advantage. A fixture always uses the ratings as they stood at the deadline.</p>
        <p>From version 2, these ratings are blended with a second set fitted to the betting odds of matches already played, which gets three quarters of the weight. About a day before the deadline, the coming match's own odds replace them where available. The strengths shown here are read back from the published expected goals of the coming fixtures.</p>
      </Maths>
    </Step>
  );
}

// ---------------------------------------------------------------- 2. talent and luck
const SEEN = 38, POS_MEAN = 0.12, K = 28;   // illustrative: an average share of 12%, and the prior worth 28 goals or shots
function season(talent: number, perMatch: number, seed: number) {
  let a = seed * 7919 + 13, s = 0, t = 0;
  const u = () => { a = (a * 48271) % 2147483647; return a / 2147483647; };
  for (let i = 0; i < 5; i++) u();
  return Array.from({ length: SEEN }, () => {
    const n = poisson(perMatch, u());
    for (let i = 0; i < n; i++) { t++; if (u() < talent) s++; }
    return { raw: t ? s / t : null, est: (s + K * POS_MEAN) / (t + K) };
  });
}

function TalentStep() {
  const [talent, setTalent] = useState(0.18), [by, setBy] = useState<"goals" | "shots">("goals"), [seed, setSeed] = useState(47), [shown, setShown] = useState(SEEN);
  const [ref, W] = useWidth();
  const pts = useMemo(() => season(talent, by === "goals" ? 1.5 : 13, seed), [talent, by, seed]);
  useEffect(() => { if (shown >= SEEN) return; const t = setTimeout(() => setShown((s) => s + 1), 55); return () => clearTimeout(t); }, [shown]);
  const again = () => { setSeed((s) => s + 1); setShown(still() ? SEEN : 1); };
  const H = 250, M = { l: 40, r: 12, t: 12, b: 30 }, top = 0.6, sx = (i: number) => M.l + (i / (SEEN - 1)) * (W - M.l - M.r), sy = (v: number) => H - M.b - (Math.min(v, top) / top) * (H - M.t - M.b);
  const line = (k: "raw" | "est") => pts.slice(0, shown).flatMap((p, i) => (p[k] === null ? [] : [`${sx(i)},${sy(p[k]!)}`])).join(" ");
  const end = pts[shown - 1];
  return (
    <Step n={2} id="player-talent" title="Player talent">
      <p>Talent is measured as a player's share of the team's attack. Early in a season that share is mostly noise, so the estimate starts at the average for the position and moves as evidence builds up.</p>
      <div className="cols">
        <div>
          <Slider label="True share" value={talent} show={pct(talent)} min={0.02} max={0.5} step={0.01} onChange={setTalent} />
          <div style={{ fontSize: 13.5, marginBottom: 4 }}>Judge the player by</div>
          <div className="seg" style={{ marginBottom: 14 }}>{(["goals", "shots"] as const).map((b) => <button key={b} className={by === b ? "on" : ""} onClick={() => setBy(b)}>{b}</button>)}</div>
          <button className="btn primary" style={{ width: "100%" }} onClick={again}>↻ Simulate another season</button>
          <p className="muted" style={{ fontSize: 13.5, marginTop: 14 }}>{by === "goals" ? "Goals are rare, so the share takes months to settle." : "Shots are frequent, so the share settles within weeks. The model relies on them more than on goals."}</p>
        </div>
        <figure ref={ref}>
          <svg width={W} height={H} role="img" aria-label="A player's observed share, the model's estimate and the truth over a season" style={{ display: "block" }}>
            {[0, 0.2, 0.4, 0.6].map((t) => <g key={t}><line x1={M.l} x2={W - M.r} y1={sy(t)} y2={sy(t)} stroke="var(--line)" /><text x={M.l - 6} y={sy(t) + 4} textAnchor="end">{pct(t)}</text></g>)}
            {[1, 10, 20, 30, 38].map((g) => <text key={g} x={sx(g - 1)} y={H - 10} textAnchor="middle">{g === 1 ? "match 1" : g}</text>)}
            <line x1={M.l} x2={W - M.r} y1={sy(talent)} y2={sy(talent)} stroke="var(--text)" strokeDasharray="5 4" />
            <polyline points={line("raw")} fill="none" stroke="var(--series-1)" strokeWidth={1.8} />
            <polyline points={line("est")} fill="none" stroke="var(--accent)" strokeWidth={3} />
          </svg>
          <div className="legend"><span><i className="dotkey" style={{ background: "var(--accent)" }} />model {pct(end.est)}</span>
            <span><i className="dotkey" style={{ background: "var(--series-1)" }} />observed {end.raw === null ? "–" : pct(end.raw)}</span>
            <span><i style={{ display: "inline-block", width: 16, borderTop: "2px dashed var(--text)", verticalAlign: "middle", marginRight: 6 }} />true</span></div>
          <figcaption>Illustrative player and settings.</figcaption>
        </figure>
      </div>
      <Maths>
        <Eq tex={String.raw`\hat\theta_i = \frac{S_i + k\,m}{T_i + k}, \qquad k = \frac{\text{noise variance}}{\text{talent variance}}`} />
        <p>S is the player's total, T the team's while the player is on the pitch, and m the average for the position. The model tracks shot share, shot quality and expected-assist share, with recent matches counting more. Using shares separates
          the player from the team, whose strength enters in step 1.</p>
        <p>How far to trust the evidence (k) comes from the data: each player-season is split into odd and even matches, two independent looks at the same player. What agrees is talent; what differs is noise.
          This beat both a tuned fixed setting and a hierarchical model. From version 2, shares of FPL's threat and creativity are used too.</p>
      </Maths>
    </Step>
  );
}

// ---------------------------------------------------------------- 3. who plays
function PlaysStep() {
  const { published: d } = useApp();   // the other views may show points already weighted by the chance of playing
  const next = (p: Player): PlayerFixture | undefined => p.fixtures.find((x) => x.gw === d.fc.deadline_gw);
  // open on a player whose place is in doubt: the sum is more interesting than for a certain starter
  const [p, setP] = useState(() => [...d.players].filter((q) => { const s = next(q)?.p_start ?? 0; return s > 0.6 && s < 0.85; }).sort((a, b) => next(b)!.xp - next(a)!.xp)[0] ?? d.players[0]);
  const f = next(p);
  const ps = f?.p_start, pb = f?.p_sub ?? 0, sub = f?.xp_sub ?? 0, st = f?.xp ?? 0;
  return (
    <Step n={3} id="plays-at-all" title="Playing time">
      <p>A separate model gives the chance that a player starts, comes on or doesn't play, using recent line-ups, minutes, squad competition and FPL's injury flags. Expected points are weighted by it.</p>
      <PlayerSearch onPick={setP} filter={(q) => next(q)?.p_start !== undefined} placeholder="Choose a player…" />
      {ps !== undefined && <>
        <div className="wdl" style={{ margin: "14px 0 10px" }} aria-label="Chance of starting, coming on and not playing">
          {([["starts", ps, "var(--series-1)", "var(--bg)"], ["comes on", pb, "var(--series-2)", "var(--bg)"], ["doesn't play", Math.max(0, 1 - ps - pb), "var(--panel-2)", undefined]] as const).filter(([, v]) => v >= 0.005)
            .map(([l, v, bg, ink]) => <span key={l} title={`${l}: ${pct(v)}`} style={{ flex: `${v} 0 0`, background: bg, color: ink }}>{v > 0.12 ? `${pct(v)} ${l}` : ""}</span>)}
        </div>
        <p style={{ fontVariantNumeric: "tabular-nums" }}><b>{p.name}:</b> {pct(ps)} × {st.toFixed(1)} points as a starter + {pct(pb)} × {sub.toFixed(1)} as a substitute = <b style={{ color: "var(--accent)" }}>{(ps * st + pb * sub).toFixed(1)} xP</b></p>
      </>}
      <Maths>
        <Eq tex={String.raw`xP = P(\text{start})\,\mathbb{E}[\text{points}\mid\text{start}] + P(\text{sub})\,\mathbb{E}[\text{points}\mid\text{sub}]`} />
        <p>Version 1 uses league line-ups, and applies injury flags by a rule of thumb. Version 2 learns what flags mean from their history since 2021, adds cup and European line-ups and FPL transfers, and
          has a neural network read each squad together, so one player's absence raises another's chance. It runs again a few hours before the deadline. <a {...linkTo("testing")}>Results →</a></p>
      </Maths>
    </Step>
  );
}

// ---------------------------------------------------------------- 4. events
function EventsStep() {
  return (
    <Step n={4} id="scoring-events" title="Scoring events">
      <p>Goals, assists, clean sheets, saves, cards, defensive contributions and bonus each have their own model. They are drawn together in one simulated match, so defenders share a clean sheet and only one player can take the three bonus points.</p>
      <Maths title="The model behind each event">
        <div style={{ overflowX: "auto" }}><table className="plain">
          <thead><tr><th>Event</th><th>Model</th><th>What drives it</th></tr></thead>
          <tbody>
            <tr><td>Goals, assists</td><td>Poisson regression</td><td>expected goals of both teams, the player's shares, minutes</td></tr>
            <tr><td>Penalties</td><td>attempts × conversion</td><td>the player's share of team penalties; Bayesian conversion rate</td></tr>
            <tr><td>Goals conceded, clean sheets</td><td>Poisson, shared by the team</td><td>one team total per match, thinned to each player's minutes</td></tr>
            <tr><td>Saves, penalty saves</td><td>Poisson</td><td>opponent strength, the keeper's save rate</td></tr>
            <tr><td>Cards</td><td>binary (cloglog)</td><td>the player's card rate, opponent, league-wide trend</td></tr>
            <tr><td>Defensive contributions</td><td>negative binomial</td><td>tackles, clearances, recoveries; 2 points at the threshold</td></tr>
            <tr><td>Minutes after a start</td><td>boosted trees, 8-model ensemble</td><td>start history, recent minutes, squad position, congestion</td></tr>
            <tr><td>Bonus</td><td>Plackett–Luce ranking</td><td>simulated events and the player's BPS rate; exactly 3-2-1 a match</td></tr>
          </tbody>
        </table></div>
        <p>Goal and assist rates then pass through a calibration curve, fitted only on earlier seasons' forecasts, that corrects slight over-confidence at the extremes.</p>
      </Maths>
    </Step>
  );
}

// ---------------------------------------------------------------- 5. distributions
function DistributionStep() {
  return (
    <Step n={5} id="distributions" title="Points distributions">
      <p>Each fixture is simulated 1,000 times. Expected points (xP) are the average, but an average hides how the points arrive: a defender who often scores 6 and a forward who alternates 2 and 13 can have the same xP.</p>
      <p>The difference matters when choosing between them. To catch up in a mini-league, take the better chance of a big score. To protect a lead, take the player who blanks less often. The two below have almost the same xP this gameweek.</p>
      <SameXp />
      <Maths>
        <Eq tex={String.raw`xP = \frac{1}{JR}\sum_{j=1}^{J}\sum_{r=1}^{R} \phi\!\left(E^{(j,r)}\right), \qquad J = 40,\; R = 25`} />
        <p>φ applies FPL's scoring rules to the simulated events E. The model draws 40 sets of its own parameters and plays 25 matches with each, so the spread covers both match luck and uncertainty about the model. In one match the second part is about 1% of the variance;
          over a season it matters more, because an error about a player repeats every week.</p>
      </Maths>
    </Step>
  );
}

// ---------------------------------------------------------------- versions
function Versions() {
  const { published: d } = useApp();
  const now = /^v\d/.test(d.fc.model.tag) ? 2 : 1;   // 'live' is version 1; xFPL's v2 (first draft) and v4 are version 2 here
  return (
    <section className="step" id="versions">
      <h3>Model versions</h3>
      <table className="plain"><tbody>{VERSIONS.map((x) => (
        <tr key={x.v}><td style={{ whiteSpace: "nowrap" }}><b>Version {x.v}</b>{x.v === now && <div style={{ color: "var(--accent)", fontSize: 12.5 }}>current</div>}</td><td style={{ whiteSpace: "nowrap" }}>{x.gws}</td><td>{x.what}</td></tr>
      ))}</tbody></table>
      <p className="muted" style={{ fontSize: 13.5, marginTop: 8 }}>Gameweeks of 2026-27. The first version 2 forecast after each gameweek is a draft: the coming match's odds, cup line-ups and learned injury flags come in about a day before the deadline. From GW19, injury news and return dates also shape later gameweeks from that point, so players' totals can move.</p>
    </section>
  );
}
