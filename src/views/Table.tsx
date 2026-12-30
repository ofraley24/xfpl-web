import katex from "katex";
import "katex/dist/katex.min.css";
import { Fragment, useEffect, useMemo, useState } from "react";
import { linkTo } from "../App";
import { ODDS_MAX_AGE_MS, ODDS_TTL_S, type CityOdds } from "../cityOdds";
import { ReliabilityChart } from "../charts";
import { useJson } from "../evidence";
import { tint } from "../ui";

// Predicted final Premier League table: xFPL/analysis/38_league_table.py (simulation and backtest),
// exported by xFPL/analysis/47_export_league_table.py to public/data/league_table.json.
interface TeamRow {
  id: number; name: string; short: string; played: number; pts_now: number; gd: number | null; pos_now: number | null;
  exp_pts: number; p10: number; p90: number; exp_pos: number; p_title: number; p_top4: number; p_releg: number;
  pos_dist: number[]; att: number | null; def: number | null;
}
interface Metric { mae: number; rps: number | null; cov80: number | null; brier_bottom3?: number | null }
interface Bin { pred: number; obs: number; n: number; lo: number; hi: number }
interface LeagueTable {
  generated_utc: string; season: string;
  meta: { as_of: string; as_of_ratings?: string; matches_played: number; n_sims: number; note?: string; ratings?: "pi" | "mix" | null };
  teams: TeamRow[];
  /** The same simulated seasons with one team relegated by a ruling: it is put last, the teams below it move up. */
  what_if_relegated?: { id: number; teams: (Pick<TeamRow, "id" | "exp_pos" | "p_title" | "p_top4" | "p_releg" | "pos_dist">)[] } | null;
  backtest: {
    league_seasons: number; seasons_total: number; leagues: string[]; test_from: string; n_teams_k16: number;
    checkpoints: { k: number; model: Metric; odds: Metric; ppg: Metric }[];
    reliability_k16: Record<"p_bottom3" | "p_top4" | "p_title", Bin[]>;
  };
}

const Eq = ({ tex }: { tex: string }) => {
  const html = useMemo(() => katex.renderToString(tex, { displayMode: true, throwOnError: false }), [tex]);
  return <div className="eq" dangerouslySetInnerHTML={{ __html: html }} />;
};
const P = (x: number) => (x < 0.005 ? (x > 0 ? "<1%" : "–") : x > 0.995 ? ">99%" : `${Math.round(100 * x)}%`);
const LEAGUE: Record<string, string> = { EPL: "Premier League", La_liga: "La Liga", Serie_A: "Serie A", Bundesliga: "Bundesliga", Ligue_1: "Ligue 1", RFPL: "Russian Premier League" };
const day = (s: string) => new Date(s.replace(" ", "T") + "Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

const APPENDIX = [
  ["a-ratings", "Team ratings"],
  ["a-match", "From ratings to scorelines"],
  ["a-season", "Simulating the season"],
  ["a-backtest", "Backtest design"],
  ["a-results", "Backtest results"],
  ["a-limits", "Limitations"],
] as const;

/** Final-points range: 80% band (10th-90th percentile), points now as a tick, expected points as a dot. */
function RangeBar({ t, lo, hi }: { t: TeamRow; lo: number; hi: number }) {
  const W = 110, x = (v: number) => 6 + ((v - lo) / (hi - lo)) * (W - 12);
  return (
    <svg width={W} height={20} style={{ display: "block" }} aria-label={`${t.name}: ${Math.round(t.exp_pts)} expected points, 80% range ${t.p10}-${t.p90}`}>
      <line x1={x(t.p10)} x2={x(t.p90)} y1={10} y2={10} stroke="var(--series-2)" strokeOpacity={0.45} strokeWidth={8} strokeLinecap="round" />
      <line x1={x(t.pts_now)} x2={x(t.pts_now)} y1={3} y2={17} stroke="var(--faint)" strokeWidth={2} />
      <circle cx={x(t.exp_pts)} cy={10} r={5} fill="var(--series-1)" />
    </svg>
  );
}

/** Chance of finishing in each position, 1..20. */
function PosDist({ t }: { t: TeamRow }) {
  const n = t.pos_dist.length, W = 520, H = 120, M = { l: 30, r: 8, t: 8, b: 24 };
  const top = Math.max(...t.pos_dist, 0.05);
  const bw = (W - M.l - M.r) / n;
  const y = (v: number) => H - M.b - (v / top) * (H - M.t - M.b);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", maxWidth: W, height: "auto" }} role="img" aria-label={`${t.name}: chance of each final position`}>
      {t.pos_dist.map((p, i) => (
        <g key={i}>
          <rect x={M.l + i * bw + 2} y={y(p)} width={bw - 4} height={H - M.b - y(p)}
            fill={i >= n - 3 ? "var(--neg, #b3361c)" : i < 4 ? "var(--series-1)" : "var(--series-2)"} opacity={0.8}>
            <title>{`${i + 1}${["st", "nd", "rd"][i] ?? "th"}: ${(100 * p).toFixed(1)}%`}</title>
          </rect>
          <text x={M.l + (i + 0.5) * bw} y={H - 8} textAnchor="middle" fontSize={10}>{i + 1}</text>
        </g>
      ))}
      <text x={4} y={M.t + 10} fontSize={10}>{P(top)}</text>
    </svg>
  );
}

/** Prediction-market chance of Man City going down; nothing when the price is missing or old. */
function CityChance() {
  const [o, setO] = useState<CityOdds | null>(null);
  useEffect(() => {
    let on = true;
    const load = () => fetch("/api/city-relegation").then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((v: CityOdds | null) => { if (on) setO(v && Date.now() - Date.parse(v.fetched_utc) < ODDS_MAX_AGE_MS ? v : null); });
    load();
    const id = setInterval(load, ODDS_TTL_S * 1000);
    return () => { on = false; clearInterval(id); };
  }, []);
  if (!o) return null;
  const at = new Date(o.fetched_utc).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
  return (
    <p style={{ margin: 0 }} title="Midpoint of the best buy and sell prices. Relegation or expulsion for any reason counts, even if an expulsion is later overturned.">
      Chance of relegation this season: <b className="num" style={{ fontSize: 20 }}>{P(o.p)}</b>{" "}
      <span className="muted" style={{ fontSize: 13 }}>Polymarket prediction market, updated {at} UK time</span>
    </p>
  );
}

/** The predicted table. `out`: a team relegated by a ruling, listed last without a points forecast. */
function TeamTable({ teams, lo, hi, attR, defR, out }: {
  teams: TeamRow[]; lo: number; hi: number; attR: (t: TeamRow) => number; defR: (t: TeamRow) => number; out?: number;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const T = teams.length;
  return (
    <div className="tablewrap">
      <table className="t">
        <thead>
          <tr>
            <th title="Ordered by expected final points">#</th><th>Team</th><th className="r">P</th><th className="r">Pts</th>
            <th>Final points</th><th className="r">Exp</th>
            <th className="r" title="Attack rating, rank of 20">Att</th><th className="r" title="Defence rating, rank of 20">Def</th>
            <th style={{ textAlign: "center" }}>Title</th><th style={{ textAlign: "center" }}>Top 4</th><th style={{ textAlign: "center" }}>Down</th>
          </tr>
        </thead>
        <tbody>
          {teams.map((t, i) => (
            <Fragment key={t.id}>
              <tr onClick={() => setOpen(open === t.id ? null : t.id)} className={i === 3 || i === T - 4 ? "cut" : undefined} style={{ cursor: "pointer" }}
                title="Click for the chance of each final position">
                <td className="muted num">{i + 1}</td>
                <td><b>{t.name}</b></td>
                <td className="r num muted">{t.played}</td>
                <td className="r num">{t.pts_now}</td>
                <td>{t.id === out ? <span className="muted">relegated by ruling</span> : <RangeBar t={t} lo={lo} hi={hi} />}</td>
                <td className="r num">{t.id === out ? <span className="muted">–</span> : <b>{Math.round(t.exp_pts)}</b>}</td>
                <td className="r num muted">{t.att == null ? "–" : attR(t)}</td>
                <td className="r num muted">{t.def == null ? "–" : defR(t)}</td>
                {([t.p_title, t.p_top4, t.p_releg] as const).map((p, j) => (
                  <td key={j} style={{ textAlign: "center" }}><span className="cell num" style={{ ...tint(p < 0.005 ? 0 : 0.08 + 0.85 * p), cursor: "inherit" }}>{p === 1 && t.id === out ? "100%" : P(p)}</span></td>
                ))}
              </tr>
              {open === t.id && t.id !== out && (
                <tr><td colSpan={11} style={{ background: "var(--panel-2)" }}>
                  <div style={{ padding: "8px 4px" }}>
                    <div className="muted" style={{ fontSize: 13, marginBottom: 4 }}><b>{t.name}</b>: chance of each final position ·
                      average finish {t.exp_pos.toFixed(1)} · 80% range {t.p10}–{t.p90} points · <a {...linkTo("fixtures")}>next fixtures →</a></div>
                    <PosDist t={t} />
                  </div>
                </td></tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Table() {
  const { v: lt, err } = useJson<LeagueTable>("/data/league_table.json");
  useEffect(() => {
    const sub = window.location.hash.slice(1);
    if (lt && sub) setTimeout(() => document.getElementById(sub)?.scrollIntoView({ behavior: "smooth" }), 60);
  }, [lt]);
  if (err) return <div className="panel">The league table file is missing ({err}). Run <code>npm run sync-data</code>.</div>;
  if (!lt) return <div className="muted">Loading…</div>;

  const T = lt.teams.length;
  const rounds = (2 * lt.meta.matches_played) / T;
  const bt = lt.backtest;
  const cp = bt.checkpoints.reduce((a, b) => (Math.abs(b.k - rounds) < Math.abs(a.k - rounds) ? b : a));
  const k16 = bt.checkpoints.find((c) => c.k === 16) ?? cp;
  // "mix": the points model's ratings (results, xG and betting odds), from gameweek 20 of 2026-27. Before that: results and xG alone.
  const mix = lt.meta.ratings === "mix";
  const lo = Math.floor(Math.min(...lt.teams.map((t) => Math.min(t.p10, t.pts_now))) / 10) * 10;
  const hi = Math.ceil(Math.max(...lt.teams.map((t) => t.p90)) / 10) * 10;
  const rank = (k: "att" | "def") => {
    const o = [...lt.teams].sort((a, b) => (b[k] ?? 0) - (a[k] ?? 0)).map((t) => t.id);
    return (t: TeamRow) => o.indexOf(t.id) + 1;
  };
  const attR = rank("att"), defR = rank("def");
  const wi = lt.what_if_relegated;
  const wiTeam = wi && lt.teams.find((t) => t.id === wi.id);
  const wiRows = wi && wiTeam && [...lt.teams.filter((t) => t.id !== wi.id), wiTeam]
    .map((t) => ({ ...t, ...wi.teams.find((w) => w.id === t.id) }));
  const relBin = bt.reliability_k16.p_bottom3.reduce((a, b) => (Math.abs(b.pred - 0.2) < Math.abs(a.pred - 0.2) ? b : a));
  const leagues = bt.leagues.map((l) => LEAGUE[l] ?? l).join(", ");
  const H = (id: string) => <span className="no">A{APPENDIX.findIndex(([k]) => k === id) + 1}</span>;

  return (
    <div className="grid" style={{ gap: 26 }}>
      <header>
        <p className="lede">The rest of the season played out {lt.meta.n_sims.toLocaleString("en-GB")} times from
          {mix ? " the same team ratings behind the fixture ticker and every player's expected points." : " team ratings built from results and expected goals."}</p>
        <div className="byline">{lt.season} · after {lt.meta.matches_played} of 380 matches · updated {day(lt.meta.as_of)}
          {lt.meta.note ? ` · ${lt.meta.note}` : ""}</div>
      </header>

      <TeamTable teams={lt.teams} {...{ lo, hi, attR, defR }} />
      <div className="legend muted" style={{ fontSize: 13, display: "flex", gap: 20, flexWrap: "wrap" }}>
        <span><svg width="12" height="12"><circle cx="6" cy="6" r="5" fill="var(--series-1)" /></svg> expected final points</span>
        <span><svg width="30" height="10"><line x1="4" x2="26" y1="5" y2="5" stroke="var(--series-2)" strokeOpacity=".45" strokeWidth="8" strokeLinecap="round" /></svg> 80% range</span>
        <span><svg width="6" height="14"><line x1="3" x2="3" y1="1" y2="13" stroke="var(--faint)" strokeWidth="2" /></svg> points now</span>
        <span>Att / Def: rating rank of {T} · Down: relegated · click a team for its position chances</span>
      </div>

      {wiTeam && wiRows && (
        <section id="city-relegated" className="grid" style={{ gap: 12 }}>
          <h2 style={{ margin: 0 }}>If {wiTeam.name} are relegated</h2>
          <CityChance />
          <p style={{ margin: 0 }}>The same simulated seasons, with {wiTeam.name} sent down by a ruling. They take one of the three
            relegation places, everyone who finished below them moves up one, and only two other teams go down. Results against them
            still count.</p>
          <TeamTable teams={wiRows} {...{ lo, hi, attR, defR }} out={wiTeam.id} />
        </section>
      )}

      <article className="article">
        <h2>How it works</h2>
        {mix ? (
          <p>Every team has an attack rating and a defence rating. They come mostly from betting odds, for the matches already played and
            for the coming gameweek, and the rest from expected goals (xG) and actual goals. These are the same ratings behind
            the <a {...linkTo("fixtures")}>fixture ticker</a> and every player's expected points.</p>
        ) : (
          <p>Every team has an attack rating and a defence rating, updated after each match from both expected goals (xG) and actual
            goals, so a side that creates plenty but hasn't been finishing isn't written off.</p>
        )}
        <p>For each remaining match the two teams' ratings, plus home advantage, give each side's expected goals. A scoreline is
          drawn from those, and the whole season is played out {lt.meta.n_sims.toLocaleString("en-GB")} times. In each run every
          team's ratings are nudged by a random amount, because nobody knows exactly how good a team is, and that uncertainty matters
          more the further away May is. "Relegated" is the share of runs in which a team finishes in the bottom three.</p>

        <h2>Does it work?</h2>
        {mix ? (
          <p>We replayed {bt.league_seasons} completed Premier League seasons ({bt.test_from} onward), stopping each one part-way through and
            predicting the final table using only what was known at the time. How the odds are used was chosen on seasons up to 2024-25,
            so only 2025-26 is a fully independent test.</p>
        ) : (
          <p>We replayed {bt.league_seasons} completed seasons across Europe's top leagues ({bt.test_from} onward), stopping each one
            part-way through and predicting the final table using only the ratings as they stood at the time. Every setting was
            chosen on earlier seasons, so none of this was tuned on the results it is scored against.</p>
        )}
        <ul>
          <li>Teams given around a {P(relBin.pred)} chance of going down with {16} games played went down {P(relBin.obs)} of the
            time ({relBin.n} teams).</li>
          <li>The 80% range contained the actual final points {P(k16.model.cov80 ?? 0)} of the time.</li>
          <li>Final points were off by {k16.model.mae.toFixed(1)} on average, against {k16.ppg.mae.toFixed(1)} for extrapolating each
            team's points per game. Betting markets do better ({k16.odds.mae.toFixed(1)}), but that benchmark uses each match's
            closing odds, which only exist on the day.</li>
        </ul>
        <p className="note">The full method, equations and backtest tables are in the appendix below.</p>

        <h2 id="appendix">Appendix: technical details</h2>
        <nav className="toc" aria-label="Appendix">{APPENDIX.map(([id, label], i) => <a key={id} href={`#${id}`}>A{i + 1}. {label}</a>)}</nav>

        <h3 id="a-ratings">{H("a-ratings")}Team ratings</h3>
        {mix && <p>Two sets of ratings are combined, with a quarter of the weight on the first and three quarters on the second (on the log
          scale of goals). The first is updated from results and xG, as described next. The second is an attack and defence model fitted to the
          goals implied by betting odds: closing odds for matches already played, recent ones counting most, and the odds saved before
          the deadline for the coming gameweek.</p>}
        <p>{mix ? "In the first set, each" : "Each"} team <i>i</i> carries an attack rating <i>a<sub>i</sub></i> and a defence rating <i>d<sub>i</sub></i>, updated after
          every match in the style of pi-ratings (Constantinou and Fenton): the ratings move in proportion to how far the match
          departed from what they predicted, measured on a blend of xG and goals. Each league has its own scoring level, and home
          advantage is learned online (including the closed-doors period of 2020-21). The update rates were fitted on matches
          before August 2019; two drift rates (league scoring level, home advantage) are re-chosen before each season using only
          the two seasons before it. {mix ? "The combined ratings also drive the player model; see" : "They are also one part of the player model's ratings; see"} <a href="/fpl-expected-points-model#team-strength">team
          strength</a> on the model page. The simulation uses the ratings after the most recent match with xG data
          {lt.meta.as_of_ratings ? ` (${day(lt.meta.as_of_ratings)})` : ""}.</p>

        <h3 id="a-match">{H("a-match")}From ratings to scorelines</h3>
        <p>For home team <i>h</i> and away team <i>a</i>, expected goals are</p>
        <Eq tex={String.raw`\lambda_{h} = \exp\!\Big(c + \eta + \tfrac{a_h - d_a}{s}\Big), \qquad \mu_{a} = \exp\!\Big(c + \tfrac{a_a - d_h}{s}\Big)`} />
        <p>with league intercept <i>c</i>, home advantage <i>η</i> and scale <i>s</i>. Goals follow independent Poisson
          distributions with a Dixon–Coles correction <i>τ</i> for the low scores (0-0, 1-0, 0-1, 1-1) that independent Poisson
          gets wrong:</p>
        <Eq tex={String.raw`\Pr(X=x,\,Y=y) \;\propto\; \tau_{\rho}(x,y;\lambda,\mu)\,\frac{\lambda^{x}e^{-\lambda}}{x!}\,\frac{\mu^{y}e^{-\mu}}{y!}, \qquad x,y \in \{0,\dots,10\}`} />
        <p>The correction <i>ρ</i> was fitted on matches before August 2019 only.</p>

        <h3 id="a-season">{H("a-season")}Simulating the season</h3>
        <p>Results already played are fixed. Every remaining fixture on FPL's fixture list is simulated
          {" "}{lt.meta.n_sims.toLocaleString("en-GB")} times. Ratings are held constant through each simulated season (they are not
          updated on simulated results); instead, each run draws one offset per team for attack and for defence,</p>
        <Eq tex={String.raw`a_i^{(r)} = a_i + \varepsilon_i^{(r)}, \quad d_i^{(r)} = d_i + \delta_i^{(r)}, \qquad \varepsilon_i^{(r)},\,\delta_i^{(r)} \sim \mathcal{N}(0,\sigma^2)`} />
        <p>held for the whole run. This is what lets a team be genuinely better or worse than its rating over months, and it widens
          the spread of final points more the more games are left. <i>σ</i> was chosen on the 2015-16 to 2018-19
          backtest seasons (A4). Tables are ordered by points, then goal difference, then goals scored, then at random. Points
          deductions are not modelled.</p>

        <h3 id="a-backtest">{H("a-backtest")}Backtest design</h3>
        <ul>
          <li><b>Data:</b> {bt.seasons_total} {mix ? <>Premier League seasons, {bt.test_from} to 2025-26. Other leagues are left out because the odds ratings
            exist for the Premier League only</> : <>league-seasons, 2015-16 to 2025-26, from the {leagues}</>}.</li>
          <li><b>Checkpoints:</b> after 10, 16, 20 and 30 of 38 rounds (scaled for shorter seasons). At each, the table is predicted
            from the ratings as they stood after that round's last match and the real remaining fixtures are simulated.</li>
          {mix ? (
            <li><b>Split:</b> <i>σ</i> and the results and xG ratings were set on seasons up to 2018-19 (drift rates walk-forward, as in A1), the
              odds ratings and the weights on seasons up to 2024-25. These figures therefore include seasons used to choose the
              settings; 2025-26 was scored once, afterwards.</li>
          ) : (
            <li><b>Split:</b> <i>σ</i> and the rating parameters chosen on seasons up to 2018-19 (drift rates walk-forward, as in A1);
              everything reported here is from the
              {" "}{bt.league_seasons} held-out league-seasons from {bt.test_from}.</li>
          )}
          <li><b>Scores:</b> mean absolute error of final points; ranked probability score (RPS) of each team's position
            distribution; coverage of the 80% range; Brier score for finishing in the bottom three.</li>
          <li><b>Benchmarks:</b> extrapolating points per game so far; and the same simulation driven by each remaining match's
            closing betting odds (Pinnacle where available, otherwise the market average). The odds benchmark uses information from
            each match day, so it is a ceiling rather than a fair competitor.</li>
        </ul>

        <h3 id="a-results">{H("a-results")}Backtest results</h3>
        <div style={{ overflowX: "auto" }}>
          <table className="plain">
            <thead><tr><th>Rounds played</th><th className="r">Points error: model</th><th className="r">points per game</th><th className="r">closing odds</th>
              <th className="r">80% range coverage</th><th className="r">RPS: model</th><th className="r">odds</th><th className="r">Bottom-3 Brier: model</th><th className="r">odds</th></tr></thead>
            <tbody>{bt.checkpoints.map((c) => (
              <tr key={c.k}><td>{c.k}</td><td className="r num"><b>{c.model.mae.toFixed(2)}</b></td><td className="r num">{c.ppg.mae.toFixed(2)}</td>
                <td className="r num">{c.odds.mae.toFixed(2)}</td><td className="r num">{P(c.model.cov80 ?? 0)}</td>
                <td className="r num">{c.model.rps?.toFixed(3)}</td><td className="r num">{c.odds.rps?.toFixed(3)}</td>
                <td className="r num">{c.model.brier_bottom3?.toFixed(3)}</td><td className="r num">{c.odds.brier_bottom3?.toFixed(3)}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <figure className="fig">
          <ReliabilityChart axis={{ x: "predicted probability (mean of bin)", y: "share that happened", unit: "teams", digits: 2, lo: 0, hi: 1, pad: 0.05, square: true }}
            sets={[
              { key: "releg", label: "Relegated", data: bt.reliability_k16.p_bottom3, color: "var(--accent)" },
              { key: "top4", label: "Top 4", data: bt.reliability_k16.p_top4, color: "var(--series-1)" },
              { key: "title", label: "Title", data: bt.reliability_k16.p_title, color: "var(--series-3)" },
            ]} />
          <figcaption><b>Reliability after 16 rounds{mix ? "" : ", held-out seasons"}.</b> Teams grouped by predicted probability; each dot is the
            share for which it happened, with a 95% interval. Dots on the dashed line are perfectly calibrated. {bt.n_teams_k16} team-seasons.</figcaption>
        </figure>

        <h3 id="a-limits">{H("a-limits")}Limitations</h3>
        <ul>
          {mix ? <li>Transfers, injuries, managerial changes and fixture congestion reach the ratings only through the odds and results of matches played
            and the coming gameweek's odds.</li>
            : <li>The ratings only know results and xG. Transfers, injuries, managerial changes and fixture congestion reach them only
              through later matches.</li>}
          <li>Ratings update when a match's xG arrives, so results from the latest gameweek can be in the table before they are in the
            ratings{lt.meta.note ? ` (here: ${lt.meta.note})` : ""}.</li>
          <li>Rating uncertainty is a single <i>σ</i> for every team and every point in the season, chosen on past seasons.</li>
          <li>Points deductions and other off-pitch decisions are not modelled in the main table{wiTeam ? `; the second table assumes ${wiTeam.name} go down and says nothing about how likely that is` : ""}.</li>
          <li>Closing odds remain better at every checkpoint: on the day, the market knows more about each match than the ratings do.</li>
        </ul>
      </article>
    </div>
  );
}
