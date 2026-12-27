// Stats: what has happened on the pitch this season, in pictures. Four tabs, each one question about teams or players.
// FPL points, prices and forecasts live elsewhere. Click a player for his shot map and percentiles.
import { useMemo, useState, type ReactNode } from "react";
import { useApp, useStored } from "../data";
import { useStats, type StatPlayer, type StatsDoc, type StatTeam } from "../stats";
import type { Pos } from "../types";
import { gwList, Notes, POS_SHAPE, TabPanel, Tabs, useTab } from "../ui";
import { Scatter, StrengthMap, useWidth } from "./StatsCharts";
import { ShotMap, StatsCard } from "./StatsCard";

const TABS = [
  { id: "teams", label: "Teams" },
  { id: "shooting", label: "Shooting" },
  { id: "creating", label: "Creating" },
  { id: "defending", label: "Defending" },
] as const;
const TOP = 30;   // a chart shows the leaders on either axis, not everyone

const v = (p: StatPlayer, k: string) => p.s.season[k] ?? 0;
const per90 = (p: StatPlayer, k: string) => (v(p, "mins") > 0 ? (90 * v(p, k)) / v(p, "mins") : 0);
/** The players who lead on either measure. */
function leaders(ps: StatPlayer[], a: (p: StatPlayer) => number, b: (p: StatPlayer) => number, n = TOP) {
  const top = (f: (p: StatPlayer) => number) => [...ps].filter((p) => f(p) > 0).sort((x, y) => f(y) - f(x)).slice(0, n);
  return [...new Set([...top(a), ...top(b)])];
}

export default function Stats() {
  const { doc, err } = useStats();
  const [tab, setTab] = useTab(TABS.map((t) => t.id), () => "teams");
  const [card, setCard] = useState<number | null>(null);
  if (err) return <div className="panel">The stats could not be loaded ({err}).</div>;
  if (!doc) return <div className="panel muted">Loading stats…</div>;
  return (
    <div className="grid">
      <div className="panel">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
          <h2 style={{ marginBottom: 0 }}>Stats</h2>
          <FindPlayer doc={doc} onPick={setCard} />
        </div>
      </div>
      <Tabs label="Stats" value={tab} onChange={setTab} tabs={TABS} />
      <TabPanel id={tab}>
        {tab === "teams" && <Teams doc={doc} />}
        {tab === "shooting" && <Shooting doc={doc} open={setCard} />}
        {tab === "creating" && <Creating doc={doc} open={setCard} />}
        {tab === "defending" && <Defending doc={doc} open={setCard} />}
      </TabPanel>
      {card !== null && <StatsCard doc={doc} id={card} onClose={() => setCard(null)} />}
      <Notes>
        <li>The season so far, through GW{doc.through_gw}. Charts per 90 minutes show players with at least {minMins(doc)} minutes.</li>
        {tab === "teams" && <li>Strengths are the model's own attack and defence ratings, as they stood before each match. The lines cross at the league's average now.</li>}
        {tab === "creating" && <li>Assists are FPL's, which also count some rebounds, own goals and penalties won, so they run ahead of xA.</li>}
        {tab === "defending" && <li>Goals prevented is the xG a keeper's side allowed while he played, minus the goals he conceded. It is partly luck and
          partly missed chances, not only saves.</li>}
        {doc.understat_standin && tab !== "defending" && <li>Shots, xG and xA are Understat's. It has been offline, so {gwList(doc.understat_standin.rounds)} use
          Opta shot data (FPL-Core-Insights), rescaled to match.</li>}
      </Notes>
    </div>
  );
}

const minMins = (doc: StatsDoc) => Math.round((30 * doc.through_gw) / 90) * 90;   // about a third of the season's minutes

function Chart({ title, how, controls, children }: { title: string; how?: string; controls?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel">
      <div className="row" style={{ justifyContent: "space-between", gap: "6px 18px" }}><h3 style={{ margin: 0 }}>{title}</h3>{controls}</div>
      {how && <p className="muted" style={{ margin: "4px 0 10px" }}>{how}</p>}
      {children}
    </section>
  );
}

type PosPick = Pos | "ALL";
function usePos(key: string, options: PosPick[]) {
  const [stored, set] = useStored<PosPick>(`stats:${key}`, "ALL");
  const pos = options.includes(stored) ? stored : "ALL";
  const label = { ALL: "All", GKP: "Keepers", DEF: "Defenders", MID: "Midfielders", FWD: "Forwards" };
  return { pos, seg: (
    <div className="seg" aria-label="Position">{options.map((p) => (
      <button key={p} className={pos === p ? "on" : ""} onClick={() => set(p)}>{p !== "ALL" && <span style={{ color: `var(--pos-${p})` }}>{POS_SHAPE[p]} </span>}{label[p]}</button>
    ))}</div>
  ) };
}
const OUTFIELD: PosPick[] = ["ALL", "DEF", "MID", "FWD"];

function FindPlayer({ doc, onPick }: { doc: StatsDoc; onPick: (id: number) => void }) {
  const { d } = useApp();
  const [q, setQ] = useState("");
  const s = q.trim().toLowerCase();
  const hits = s.length < 2 ? [] : doc.players.filter((p) => p.name.toLowerCase().includes(s) || d.byId.get(p.id)?.full_name.toLowerCase().includes(s))
    .sort((a, b) => v(b, "mins") - v(a, "mins")).slice(0, 8);
  return (
    <div style={{ position: "relative" }}>
      <input type="text" value={q} placeholder="Find a player…" aria-label="Find a player" onChange={(e) => setQ(e.target.value)} style={{ width: 220 }} />
      {hits.length > 0 && (
        <div className="picklist finder">{hits.map((p) => (
          <button key={p.id} onClick={() => { onPick(p.id); setQ(""); }}><b>{p.name}</b><span className="muted">{d.teams.get(p.team)?.short}</span></button>
        ))}</div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- teams
function Teams({ doc }: { doc: StatsDoc }) {
  return (
    <>
      <Chart title="How strong is every team?" how="Better attacks to the right, better defences higher up. Choose a club to see its path since GW1.">
        <StrengthMap teams={doc.teams} />
      </Chart>
      <div className="two">
        <Chart title="Goals scored" how="From expected goals (ring) to actual goals (dot). Blue is more than expected."><Dumbbells teams={doc.teams} goals="gf" xg="xg" /></Chart>
        <Chart title="Goals conceded" how="Blue is fewer than expected."><Dumbbells teams={doc.teams} goals="ga" xg="xga" low /></Chart>
      </div>
    </>
  );
}

/** One row a team: a ring at expected goals, a dot at actual goals. */
function Dumbbells({ teams, goals, xg, low = false }: { teams: StatTeam[]; goals: string; xg: string; low?: boolean }) {
  const [ref, W] = useWidth();
  const rows = teams.map((t) => ({ t, g: t.s.season[goals] ?? 0, x: t.s.season[xg] ?? 0 })).sort((a, b) => (low ? a.g - b.g || a.x - b.x : b.g - a.g || b.x - a.x));
  const max = Math.max(...rows.flatMap((r) => [r.g, r.x])) * 1.04, L = 44, R = 34, H = 24, sx = (x: number) => L + (x / max) * (W - L - R);
  return (
    <div ref={ref}>
      <svg width={W} height={rows.length * H + 22} role="img" aria-label={`Actual and expected goals ${low ? "conceded" : "scored"} by team`}>
        {[0, 10, 20, 30, 40, 50].filter((t) => t <= max).map((t) => <g key={t}><line x1={sx(t)} x2={sx(t)} y1={0} y2={rows.length * H} stroke="var(--line)" /><text x={sx(t)} y={rows.length * H + 15} textAnchor="middle">{t}</text></g>)}
        {rows.map(({ t, g, x }, i) => {
          const y = i * H + H / 2, c = (low ? g <= x : g >= x) ? "var(--good)" : "var(--bad)";
          return (
            <g key={t.id}>
              <title>{`${t.name}: ${g} goals from ${x.toFixed(1)} xG${low ? " against" : ""}`}</title>
              <rect x={0} y={i * H} width={W} height={H} fill="transparent" />
              <text x={0} y={y + 4} style={{ fill: "var(--text)", fontSize: 12.5, fontWeight: 650 }}>{t.short}</text>
              <line x1={sx(g)} x2={sx(x)} y1={y} y2={y} stroke={c} strokeWidth={4} opacity={0.45} />
              <circle cx={sx(x)} cy={y} r={4.5} fill="var(--bg)" stroke={c} strokeWidth={1.8} />
              <circle cx={sx(g)} cy={y} r={5.5} fill={c} />
              <text x={W} y={y + 4} textAnchor="end" style={{ fill: c, fontSize: 12, fontWeight: 650 }}>{signed(g - x)}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
const signed = (x: number, dp = 1) => (Math.abs(x) < 0.5 * 10 ** -dp ? (0).toFixed(dp) : `${x > 0 ? "+" : "−"}${Math.abs(x).toFixed(dp)}`);

// ---------------------------------------------------------------- shooting
function Shooting({ doc, open }: { doc: StatsDoc; open: (id: number) => void }) {
  const { d } = useApp();
  const { pos, seg } = usePos("shooting", OUTFIELD);
  const pool = useMemo(() => doc.players.filter((p) => p.pos !== "GKP" && (pos === "ALL" || p.pos === pos)), [doc, pos]);
  const pts = useMemo(() => leaders(pool, (p) => v(p, "g"), (p) => v(p, "uxg")).map((p) => ({ id: p.id, label: p.name, pos: p.pos, x: v(p, "uxg"), y: v(p, "g") })), [pool]);
  const maps = useMemo(() => [...pool].sort((a, b) => v(b, "uxg") - v(a, "uxg")).slice(0, 6), [pool]);
  return (
    <>
      <Chart title="Who is finishing their chances?" how="Above the line, more goals than the chances were worth. Below it, fewer." controls={seg}>
        <Scatter pts={pts} x="Expected goals (xG)" y="Goals" diagonal whole onPick={open} />
      </Chart>
      <Chart title="Where the best chances fall" how="Every shot this season by the six players with the most xG. Bigger circles are better chances; filled ones are goals.">
        <div className="shotgrid">{maps.map((p) => (
          <button key={p.id} onClick={() => open(p.id)}>
            <span className="row" style={{ justifyContent: "space-between", gap: 6 }}><b>{p.name} <span className="muted" style={{ fontWeight: 400 }}>{d.teams.get(p.team)?.short}</span></b>
              <span className="num muted">{v(p, "g")} from {v(p, "uxg").toFixed(1)} xG</span></span>
            <ShotMap shots={p.shots} small />
          </button>
        ))}</div>
      </Chart>
    </>
  );
}

// ---------------------------------------------------------------- creating
function Creating({ doc, open }: { doc: StatsDoc; open: (id: number) => void }) {
  const { pos, seg } = usePos("creating", OUTFIELD);
  const pool = useMemo(() => doc.players.filter((p) => p.pos !== "GKP" && (pos === "ALL" || p.pos === pos)), [doc, pos]);
  const made = useMemo(() => leaders(pool, (p) => v(p, "a"), (p) => v(p, "uxa")).map((p) => ({ id: p.id, label: p.name, pos: p.pos, x: v(p, "uxa"), y: v(p, "a") })), [pool]);
  const both = useMemo(() => leaders(pool.filter((p) => v(p, "mins") >= minMins(doc)), (p) => per90(p, "npxg"), (p) => per90(p, "uxa"))
    .map((p) => ({ id: p.id, label: p.name, pos: p.pos, x: per90(p, "npxg"), y: per90(p, "uxa") })), [pool, doc]);
  return (
    <>
      <Chart title="Whose passes are being finished?" how="Above the line, more assists than the passes were worth. Below it, team-mates are missing." controls={seg}>
        <Scatter pts={made} x="Expected assists (xA)" y="Assists" diagonal whole onPick={open} />
      </Chart>
      <Chart title="Shooters and creators" how="Per 90 minutes, without penalties. The top right does both.">
        <Scatter pts={both} x="Non-penalty xG per 90" y="xA per 90" onPick={open} />
      </Chart>
    </>
  );
}

// ---------------------------------------------------------------- defending
const ACTIONS = [
  { key: "cbi", label: "Clearances, blocks and interceptions", color: "var(--series-1)" },
  { key: "tkl", label: "Tackles", color: "var(--series-2)" },
  { key: "rec", label: "Ball recoveries", color: "var(--series-3)" },
] as const;

function Defending({ doc, open }: { doc: StatsDoc; open: (id: number) => void }) {
  const { d } = useApp();
  const { pos, seg } = usePos("defending", OUTFIELD);
  const [sort, setSort] = useStored<string>("stats:action", "all");
  const total = (p: StatPlayer) => ACTIONS.reduce((s, a) => s + per90(p, a.key), 0);
  const val = (p: StatPlayer) => (ACTIONS.some((a) => a.key === sort) ? per90(p, sort) : total(p));
  const parts = ACTIONS.some((a) => a.key === sort) ? ACTIONS.filter((a) => a.key === sort) : [...ACTIONS];
  const rows = doc.players.filter((p) => p.pos !== "GKP" && (pos === "ALL" || p.pos === pos) && v(p, "mins") >= minMins(doc)).sort((a, b) => val(b) - val(a)).slice(0, 15);
  const top = val(rows[0]);
  const keepers = doc.players.filter((p) => p.pos === "GKP" && v(p, "mins") >= minMins(doc)).map((p) => ({ p, x: v(p, "fxgc") - v(p, "gc") })).sort((a, b) => b.x - a.x);
  const reach = Math.max(...keepers.map((k) => Math.abs(k.x)));
  const who = (p: StatPlayer) => <span className="who"><b>{p.name}</b> <span className="muted">{d.teams.get(p.team)?.short}</span></span>;
  return (
    <>
      <Chart title="Who does the most defending?" how="Defensive actions per 90 minutes." controls={seg}>
        <div className="seg" style={{ marginBottom: 12 }} aria-label="Kind of action">
          <button className={parts.length > 1 ? "on" : ""} onClick={() => setSort("all")}>Everything</button>
          {ACTIONS.map((a) => <button key={a.key} className={sort === a.key ? "on" : ""} onClick={() => setSort(a.key)}><span style={{ color: a.color }}>■</span> {a.label}</button>)}
        </div>
        <div className="bars">{rows.map((p) => (
          <button key={p.id} onClick={() => open(p.id)} title={ACTIONS.map((a) => `${a.label}: ${per90(p, a.key).toFixed(1)}`).join(" · ")}>
            {who(p)}
            <span className="track">{parts.map((a) => <i key={a.key} style={{ width: `${(100 * per90(p, a.key)) / top}%`, background: a.color }} />)}</span>
            <span className="num">{val(p).toFixed(1)}</span>
          </button>
        ))}</div>
      </Chart>
      <Chart title="Which keepers are beating expectation?" how="Goals prevented: expected goals conceded minus goals conceded.">
        <div className="bars">{keepers.map(({ p, x }) => (
          <button key={p.id} onClick={() => open(p.id)} title={`${v(p, "gc")} conceded from ${v(p, "fxgc").toFixed(1)} expected · ${v(p, "saves")} saves`}>
            {who(p)}
            <span className="track mid"><i style={{ position: "absolute", left: x >= 0 ? "50%" : undefined, right: x < 0 ? "50%" : undefined, width: `${(50 * Math.abs(x)) / reach}%`, background: x >= 0 ? "var(--good)" : "var(--bad)" }} /></span>
            <span className="num">{signed(x)}</span>
          </button>
        ))}</div>
      </Chart>
    </>
  );
}
