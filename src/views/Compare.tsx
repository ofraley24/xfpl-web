// Up to four players side by side: projections, strengths and weaknesses, this season's numbers, form and shots.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import "../compare.css";
import { suggestions } from "../compareIdeas";
import { forecastSpokes, kindOf, measure, MIN_MINS, peersOf, ROWS, rowSpots, seasonSpokes, standouts, type Spoke } from "../compareStats";
import { fixturesIn, fmt, gwXp, partsInPoints, pct, rangeXp, useApp, useStored, XP_TITLE } from "../data";
import { gwPmf, topChances } from "../prob";
import { useStats, type StatPlayer } from "../stats";
import { Tooltip } from "../Tooltip";
import type { Player, Pos } from "../types";
import { heat, NoteRef, Notes, PlayerName, PlayerSearch, PmfBars, PosChip, RangePicker, StandinNote, StatusChip, TeamShort, tint } from "../ui";
import type { Elite } from "./EliteTable";
import { ShotMap } from "./StatsCard";

const MAX = 4;
const col = (slot: number) => `var(--cmp-${slot})`;
const PLURAL: Record<Pos, string> = { GKP: "goalkeepers", DEF: "defenders", MID: "midfielders", FWD: "forwards" };
const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const lower = (s: string) => (/^x|^\d/.test(s) ? s : s[0].toLowerCase() + s.slice(1)).replace("def. ", "defensive ").replace("non-pen. ", "non-penalty ");
const ordinal = (x: number) => { const n = Math.min(99, Math.max(1, Math.round(100 * x))); return `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`; };

/** A player and the slot whose colour and marker he keeps for as long as he is on the page. */
interface Pick { p: Player; slot: number }

const markPath = (slot: number, x: number, y: number, r: number) =>
  slot === 0 ? `M ${x - r} ${y} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0`
    : slot === 1 ? `M ${x - r * 0.88} ${y - r * 0.88} h ${1.76 * r} v ${1.76 * r} h ${-1.76 * r} z`
      : slot === 2 ? `M ${x} ${y - r * 1.2} L ${x + r * 1.1} ${y + r * 0.8} L ${x - r * 1.1} ${y + r * 0.8} z`
        : `M ${x} ${y - r * 1.25} L ${x + r * 1.15} ${y} L ${x} ${y + r * 1.25} L ${x - r * 1.15} ${y} z`;
const Dot = ({ slot, x, y, r = 5 }: { slot: number; x: number; y: number; r?: number }) =>
  <path d={markPath(slot, x, y, r)} fill={col(slot)} stroke="var(--bg)" strokeWidth={1.5} />;
const Mark = ({ slot }: { slot: number }) => <svg className="cmp-mark" width={13} height={13} aria-hidden="true"><path d={markPath(slot, 6.5, 6.5, 5)} fill={col(slot)} /></svg>;
const Who = ({ k }: { k: Pick }) => <span className="cmp-who"><Mark slot={k.slot} /><PlayerName p={k.p} /></span>;

type Tip = { x: number; y: number; body: ReactNode } | null;
function useTip() {
  const [tip, setTip] = useState<Tip>(null);
  return {
    on: (body: ReactNode) => ({ onMouseMove: (e: MouseEvent) => setTip({ x: e.clientX, y: e.clientY, body }), onMouseLeave: () => setTip(null) }),
    node: tip && <Tooltip x={tip.x} y={tip.y}>{tip.body}</Tooltip>,
  };
}
/** Tooltip body: a heading and one line per player. */
const lines = (head: ReactNode, picks: Pick[], val: (i: number) => ReactNode) => (
  <><b>{head}</b>{picks.map((k, i) => <div key={k.p.id} className="cmp-who" style={{ display: "flex" }}><Mark slot={k.slot} />{k.p.name} <span className="spacer" /> <span className="num">{val(i)}</span></div>)}</>
);

const idsInUrl = () => (new URLSearchParams(window.location.search).get("players") ?? "").split("-").map(Number).filter((x) => x > 0).slice(0, MAX);

/** The players on the page. A link's ?players=1-2 comes first, then the ones picked earlier on this browser; the address follows the choice. */
function usePicks(example: Player[]): { picks: Pick[]; isExample: boolean } {
  const { d, compare, setCompare } = useApp();
  const asked = useRef<number[] | null>(idsInUrl());
  const slots = useRef(new Map<number, number>()), wasExample = useRef(true);
  useEffect(() => {
    const want = asked.current?.filter((id) => d.byId.has(id));
    asked.current = null;
    if (want?.length && want.join() !== compare.join()) { setCompare(want); return; }
    const q = compare.length ? `?players=${compare.join("-")}` : "";
    if (window.location.search !== q) window.history.replaceState(null, "", window.location.pathname + q + window.location.hash);
  }, [compare, d, setCompare]);
  const mine = compare.map((id) => d.byId.get(id)).filter((p): p is Player => !!p);
  const ps = mine.length ? mine : example;
  // the example's colours are not kept for the visitor's own choice
  if (wasExample.current !== !mine.length) { slots.current.clear(); wasExample.current = !mine.length; }
  for (const id of [...slots.current.keys()]) if (!ps.some((p) => p.id === id)) slots.current.delete(id);
  const picks = ps.map((p) => {
    if (!slots.current.has(p.id)) slots.current.set(p.id, [0, 1, 2, 3].find((s) => ![...slots.current.values()].includes(s)) ?? 0);
    return { p, slot: slots.current.get(p.id)! };
  });
  return { picks, isExample: !mine.length };
}

function useElite() {
  const [el, setEl] = useState<Elite | null>(null);
  useEffect(() => { fetch("/data/elite_ownership.json").then((r) => (r.ok ? r.json() : null)).then(setEl).catch(() => { /* the row is left out */ }); }, []);
  return el;
}

export default function Compare() {
  const { d, from, to, setCompare } = useApp();
  const { doc } = useStats();
  const ideas = useMemo(() => suggestions(d.players, from, to), [d, from, to]);
  const { picks, isExample } = usePicks(ideas[0] ?? []);
  const sp = useMemo(() => new Map(doc?.players.map((p) => [p.id, p])), [doc]);
  const stats = picks.map((k) => sp.get(k.p.id));
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard?.writeText(`${window.location.origin}${window.location.pathname}?players=${picks.map((k) => k.p.id).join("-")}`)
    .then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => { /* the address bar has the same link */ });
  return (
    <div className="grid" style={{ gap: 26 }}>
      <div className="panel">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div className="row">
            {isExample || picks.length < MAX
              ? <PlayerSearch onPick={(p) => setCompare([...(isExample ? [] : picks.map((k) => k.p.id)), p.id])} filter={(p) => isExample || !picks.some((k) => k.p.id === p.id)} placeholder={isExample ? "Pick your first player…" : "Add a player…"} />
              : <span className="muted">Four players is the most. Remove one to add another.</span>}
            {!isExample && <><button className="btn small" onClick={copy}>{copied ? "Link copied" : "Copy link"}</button><button className="btn small" onClick={() => setCompare([])}>Clear</button></>}
          </div>
          <RangePicker />
        </div>
        <div className="row" style={{ marginTop: 10, gap: "4px 14px", fontSize: 13 }}>
          <span className="muted">{isExample ? "This is an example. Search above, or try:" : "Similar prices, high projections:"}</span>
          {ideas.map(([a, b]) => <button key={a.id} className="btn small" onClick={() => setCompare([a.id, b.id])}>{a.name} v {b.name}</button>)}
        </div>
      </div>
      {picks.length > 0 && <>
        <Cards picks={picks} fixed={isExample} />
        <Web picks={picks} stats={stats} all={doc?.players ?? null} />
        <Weeks picks={picks} />
        <Sources picks={picks} />
        {doc && <Season picks={picks} stats={stats} all={doc.players} />}
        {doc && <Form picks={picks} stats={stats} through={doc.through_gw} />}
        {doc && <Shots picks={picks} stats={stats} />}
        <Foot />
      </>}
    </div>
  );
}

function Foot() {
  const { mode } = useApp();
  return (
    <Notes>
      <li>xP is {mode === "start" ? "given a start" : "the full model, weighted by the chance he starts or comes on"}. Fixtures you switch off on the Points page or a player's card are left out here too.</li>
      <li>A percentile is the share of the group a player beats: 90th means better than about 90% of them. This season's group is everyone in the same position, or positions, with {MIN_MINS} or more minutes. The forecast's group is likely starters. For expected goals conceded, further out means fewer.</li>
      <li>From each player's full points distribution for that gameweek. Level scores are split evenly. Scores are treated as independent, which is a simplification for team-mates and opponents.</li>
      <li>xG, xA, shots and chances created are from Understat; the rest is from FPL. They are what has happened. The projections are what the model expects.</li>
      <StandinNote />
    </Notes>
  );
}

function Cards({ picks, fixed }: { picks: Pick[]; fixed: boolean }) {
  const { from, to, excluded, mode, toggleCompare } = useApp();
  const el = useElite();
  const span = from === to ? `GW${from}` : `GW${from}–${to}`;
  const rows = picks.map((k) => ({ ...k, xp: rangeXp(k.p, from, to, excluded) })).sort((a, b) => b.xp - a.xp);
  const [a, b] = rows;
  const gap = b ? a.xp - b.xp : 0, weeks = to - from + 1;
  const value = [...rows].sort((x, y) => y.xp / y.p.price - x.xp / x.p.price)[0];
  return (
    <>
      <div className="cmp-cards" style={{ "--n": Math.max(2, picks.length) } as CSSProperties}>
        {picks.map(({ p, slot }) => {
          const xp = rangeXp(p, from, to, excluded), next = p.fixtures[0], e = el?.players.find((x) => x.id === p.id);
          return (
            <div key={p.id} className="cmp-card" style={{ "--c": col(slot) } as CSSProperties}>
              {!fixed && <button className="btn small x" aria-label={`Remove ${p.name}`} onClick={() => toggleCompare(p.id)}>✕</button>}
              <div className="name"><Mark slot={slot} /> <PlayerName p={p} /></div>
              <div className="row" style={{ gap: 6, marginTop: 4 }}><PosChip pos={p.pos} /><TeamShort id={p.team} /><StatusChip p={p} /></div>
              <div className="big">{fmt(xp)}</div>
              <div className="muted" title={XP_TITLE[mode]} style={{ fontSize: 12.5 }}>expected points, {span}</div>
              <dl>
                <dt>Price</dt><dd>£{fmt(p.price)}m</dd>
                <dt title="Expected points per £1m">xP per £m</dt><dd>{fmt(xp / p.price, 2)}</dd>
                {next?.p_start !== undefined && <><dt>Starts in GW{next.gw}</dt><dd>{pct(next.p_start)}</dd></>}
                <dt>Owned by</dt><dd>{fmt(p.own)}%</dd>
                {el && <><dt title={`Picked for GW${el.gw} by the ${el.top10k_managers.toLocaleString()} highest-ranked managers`}>In the top 10,000</dt><dd>{pct(e?.top10k_own ?? 0)}</dd></>}
              </dl>
              {p.news && <div className="faint" style={{ fontSize: 12, marginTop: 6 }}>{p.news}</div>}
            </div>
          );
        })}
      </div>
      {b && <p className="cmp-verdict">
        {gap / weeks < 0.15 ? <>There is little between {a.p.name} and {b.p.name} over {span}: {fmt(a.xp)} expected points against {fmt(b.xp)}.</>
          : <>{a.p.name} has the highest projection over {span}: {fmt(a.xp)} expected points, {fmt(gap)} more than {b.p.name}.</>}
        {value.p.id !== a.p.id && <> {value.p.name} gives more for the money.</>}
      </p>}
    </>
  );
}

// ---------------------------------------------------------------- the web
function Web({ picks, stats, all }: { picks: Pick[]; stats: (StatPlayer | undefined)[]; all: StatPlayer[] | null }) {
  const { d, from, to, excluded } = useApp();
  const [view, setView] = useStored<"season" | "forecast">("cmp:web", "season");
  const pos = [...new Set(picks.map((k) => k.p.pos))], kind = kindOf(pos);
  const spokes = useMemo(() => (view === "season" ? (all ? seasonSpokes(stats, peersOf(all, pos), kind) : [])
    : forecastSpokes(picks.map((k) => k.p), d.players, kind, from, to, excluded)), [view, all, picks.map((k) => k.p.id).join(), d, from, to, excluded]); // eslint-disable-line react-hooks/exhaustive-deps
  const [lit, setLit] = useState<number | null>(null);
  const group = and(pos.map((x) => PLURAL[x]));
  return (
    <section className="cmp-section">
      <div className="cmp-head"><h2>Strengths and weaknesses</h2>
        {kind !== "mixed" && <span className="seg"><button className={view === "season" ? "on" : ""} onClick={() => setView("season")}>This season</button><button className={view === "forecast" ? "on" : ""} onClick={() => setView("forecast")}>Forecast</button></span>}
      </div>
      {kind === "mixed" ? <p className="muted">Goalkeepers and outfield players are measured on different things, so there is no web for this group. The rest of the page still compares them.</p> : <>
        <p className="sub">{view === "season" ? <>Per 90 minutes, against {group} with {MIN_MINS}+ minutes.</> : <>What the model expects {from === to ? `in GW${from}` : `over GW${from}–${to}`}, against {group} likely to start.</>} <NoteRef n={2} label="Further out is better." /></p>
        <div className="cmp-web">
          {spokes.length ? <Radar spokes={spokes} picks={picks} lit={lit} /> : <div className="muted">Loading stats…</div>}
          <div className="cmp-key">
            {spokes.length > 0 && picks.map((k, i) => {
              const s = standouts(spokes, i);
              return (
                <div key={k.p.id} onMouseEnter={() => setLit(i)} onMouseLeave={() => setLit(null)}>
                  <Who k={k} />
                  {!s.ranked ? <p className="muted">{view === "season" ? `Fewer than ${MIN_MINS} league minutes this season, so he is not on the web. Try the forecast.` : "No fixtures in these gameweeks."}</p> : <>
                    {s.strong.length > 0 && <p><b>Strong:</b> {s.strong.map(lower).join(", ")}</p>}
                    {s.weak.length > 0 && <p><b>Weak:</b> {s.weak.map(lower).join(", ")}</p>}
                    {!s.strong.length && !s.weak.length && <p className="muted">Mid-range on everything here.</p>}
                  </>}
                </div>
              );
            })}
          </div>
        </div>
      </>}
    </section>
  );
}

function Radar({ spokes, picks, lit }: { spokes: Spoke[]; picks: Pick[]; lit: number | null }) {
  const t = useTip();
  const W = 520, H = 420, cx = W / 2, cy = H / 2, R = 150, n = spokes.length;
  const at = (i: number, r: number) => { const a = (2 * Math.PI * i) / n - Math.PI / 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const; };
  const ring = (r: number) => spokes.map((_, i) => at(i, r).join(",")).join(" ");
  const order = picks.map((_, i) => i).sort((a, b) => Number(a === lit) - Number(b === lit));
  const show = (i: number) => spokes.some((s) => s.points[i].at !== null);
  return (
    <div>
      <svg className="cmp-radar" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Web chart of ${and(picks.map((k) => k.p.name))}: ${spokes.map((s) => s.label).join(", ")}`}>
        {spokes.map((s, i) => {
          const a = at(i - 0.5, R + 42), b = at(i + 0.5, R + 42);
          return <path key={s.key} className="hit" d={`M ${cx} ${cy} L ${a.join(" ")} L ${b.join(" ")} z`}
            {...t.on(<>{lines(s.label, picks, (j) => s.points[j].at === null ? "–" : <><b>{s.points[j].text}</b> · {ordinal(s.points[j].at!)}</>)}<div className="muted" style={{ marginTop: 4 }}>{s.desc}</div></>)} />;
        })}
        <g pointerEvents="none">
          {[0.25, 0.5, 0.75, 1].map((r) => <polygon key={r} points={ring(R * r)} fill="none" stroke={r === 0.5 ? "var(--faint)" : "var(--line-strong)"} strokeWidth={r === 0.5 ? 1.2 : 0.8} strokeDasharray={r === 0.5 ? "4 3" : undefined} />)}
          {spokes.map((s, i) => { const [x, y] = at(i, R); return <line key={s.key} x1={cx} y1={cy} x2={x} y2={y} stroke="var(--line)" />; })}
          {order.filter(show).map((i) => {
            const pts = spokes.map((s, j) => at(j, R * Math.max(0.02, s.points[i].at ?? 0)));
            return (
              <g key={picks[i].p.id} opacity={lit !== null && lit !== i ? 0.2 : 1}>
                <polygon points={pts.map((q) => q.join(",")).join(" ")} fill={col(picks[i].slot)} fillOpacity={lit === i ? 0.22 : picks.length > 2 ? 0.05 : 0.12} stroke={col(picks[i].slot)} strokeWidth={2.2} strokeLinejoin="round" />
                {pts.map(([x, y], j) => <Dot key={j} slot={picks[i].slot} x={x} y={y} />)}
              </g>
            );
          })}
          {spokes.map((s, i) => {
            const [x, y] = at(i, R + 20), side = Math.abs(x - cx) < 8 ? "middle" : x > cx ? "start" : "end";
            return <text key={s.key} x={x} y={y + 4} textAnchor={side} style={{ fill: "var(--text)", fontSize: 13.5, fontWeight: 600 }}>{s.label}</text>;
          })}
        </g>
      </svg>
      <p className="faint" style={{ textAlign: "center", fontSize: 12, margin: "0 0 4px" }}>Dashed ring: middle of the group. Outer edge: the best.</p>
      {t.node}
    </div>
  );
}

// ---------------------------------------------------------------- week by week
function Weeks({ picks }: { picks: Pick[] }) {
  const { d, from, to, excluded } = useApp();
  const t = useTip();
  const gws = d.gws.filter((g) => g >= from && g <= to);
  const [want, setGw] = useState<number>(from);
  const gw = gws.includes(want) ? want : gws[0];
  const zero = { lo: 0, p: [1] };
  // a player without a fixture scores nothing; one whose distribution is missing leaves the week without chances
  const chances = (g: number) => {
    const ds = picks.map((k) => (fixturesIn(k.p, g, g, excluded).length ? gwPmf(k.p, g, excluded) : zero));
    return picks.length > 1 && ds.every((x) => x) && ds.some((x) => x !== zero) ? topChances(ds.map((x) => x!)) : null;
  };
  const byGw = new Map(gws.map((g) => [g, chances(g)]));
  const sel = picks.map((k) => ({ k, pmf: gwPmf(k.p, gw, excluded), fx: fixturesIn(k.p, gw, gw, excluded) }));
  // one scale for every chart, so that the same score sits in the same place
  const low = Math.min(0, ...sel.map((s) => s.pmf?.lo ?? 0));
  const top = Math.max(0, ...sel.map((s) => (s.pmf ? Math.max(...s.pmf.p) : 0)));
  const opp = (f: Player["fixtures"][number]) => { const s = d.teams.get(f.opp)?.short ?? "?"; return `${s} (${f.home ? "H" : "A"})`; };
  const some = (p: number[], lo: number, ok: (x: number) => boolean) => p.reduce((s, v, i) => s + (ok(lo + i) ? v : 0), 0);
  return (
    <section className="cmp-section">
      <h2>Week by week</h2>
      <p className="sub">Expected points in each fixture{picks.length > 1 && <>, and <NoteRef n={3} label="the chance each player scores the most" /></>}. Pick a gameweek to see the spread of scores.</p>
      <div className="cmp-table">
        <table>
          <thead><tr><th scope="col">Player</th>{gws.map((g) => <th key={g} scope="col"><button className={g === gw ? "on" : ""} aria-pressed={g === gw} onClick={() => setGw(g)}>GW{g}</button></th>)}{gws.length > 1 && <th scope="col">Total</th>}</tr></thead>
          <tbody>
            {picks.map((k) => (
              <tr key={k.p.id}>
                <td><Who k={k} /></td>
                {gws.map((g) => {
                  const fx = fixturesIn(k.p, g, g, excluded), v = gwXp(k.p, g, excluded);
                  return <td key={g}>{fx.length ? <div className="fx num" style={heat(v, 7)}><b>{fmt(v)}</b><small>{fx.map(opp).join(", ")}</small></div> : <span className="faint">none</span>}</td>;
                })}
                {gws.length > 1 && <td className="num"><b>{fmt(rangeXp(k.p, from, to, excluded))}</b></td>}
              </tr>
            ))}
            {picks.length > 1 && <tr>
              <td className="muted" style={{ fontSize: 12 }}>Most likely top scorer</td>
              {gws.map((g) => {
                const c = byGw.get(g);
                if (!c) return <td key={g} className="faint">–</td>;
                const best = c.indexOf(Math.max(...c));
                return (
                  <td key={g} {...t.on(lines(`Scores the most in GW${g}`, picks, (i) => pct(c[i])))}>
                    <div className="cmp-share">{c.map((x, i) => <i key={i} style={{ width: `${100 * x}%`, background: col(picks[i].slot) }} />)}</div>
                    <span className="cmp-who num" style={{ gap: 4 }}><Mark slot={picks[best].slot} />{pct(c[best])}</span>
                  </td>
                );
              })}
              {gws.length > 1 && <td />}
            </tr>}
          </tbody>
        </table>
      </div>
      <div className={`cmp-pmfs ${picks.length === 4 ? "two-up" : ""}`}>
        {sel.map(({ k, pmf, fx }) => (
          <div key={k.p.id}>
            <div className="row" style={{ gap: 8 }}><Who k={k} /><span className="muted">GW{gw}{fx.length ? ` v ${fx.map(opp).join(", ")}` : ""}</span></div>
            {pmf ? <>
              <PmfBars pmf={{ lo: low, p: [...new Array(pmf.lo - low).fill(0), ...pmf.p] }} width={290} height={70} maxPts={18} scale={top} />
              <div className="row muted" style={{ fontSize: 12.5, gap: 14 }}>
                <span>2 or fewer <b className="num">{pct(some(pmf.p, pmf.lo, (x) => x <= 2))}</b></span>
                <span>5+ <b className="num">{pct(some(pmf.p, pmf.lo, (x) => x >= 5))}</b></span>
                <span>10+ <b className="num">{pct(some(pmf.p, pmf.lo, (x) => x >= 10))}</b></span>
              </div>
            </> : <p className="muted">{fx.length ? "No distribution for this fixture." : "No fixture."}</p>}
          </div>
        ))}
      </div>
      {t.node}
    </section>
  );
}

// ---------------------------------------------------------------- where the points come from
function Sources({ picks }: { picks: Pick[] }) {
  const { from, to, excluded } = useApp();
  const rows = new Map<string, { label: string; v: number[] }>();
  picks.forEach((k, i) => fixturesIn(k.p, from, to, excluded).forEach((f) => partsInPoints(k.p.pos, f.parts).forEach((r) => {
    const o = rows.get(r.key) ?? { label: r.label, v: picks.map(() => 0) };
    o.v[i] += r.pts;
    rows.set(r.key, o);
  })));
  const list = [...rows.values()].filter((r) => r.v.some((x) => Math.abs(x) >= 0.05)).sort((a, b) => b.v.reduce((s, x) => s + x, 0) - a.v.reduce((s, x) => s + x, 0));
  if (!list.length) return null;
  const hi = Math.max(...list.flatMap((r) => r.v), 0.1), lo = Math.min(0, ...list.flatMap((r) => r.v));
  // room for the figures: the bars use the middle of the row
  const left = lo < 0 ? 9 : 0, room = 86 - left, zero = left + (-lo / (hi - lo)) * room, w = (x: number) => (Math.abs(x) / (hi - lo)) * room;
  return (
    <section className="cmp-section">
      <h2>Where the points come from</h2>
      <p className="sub">Expected points from each source, {from === to ? `GW${from}` : `GW${from}–${to} added up`}.</p>
      <div className="legend">{picks.map((k) => <span key={k.p.id} className="cmp-who"><Mark slot={k.slot} />{k.p.name}</span>)}</div>
      <div className="cmp-src">
        {list.map((r) => [
          <div key={`${r.label}l`} className="l">{r.label}</div>,
          <div key={`${r.label}b`} className="b">
            {r.v.map((x, i) => (
              <div key={picks[i].p.id} className="cmp-bar" title={`${picks[i].p.name}: ${x.toFixed(2)}`}>
                <i style={{ background: col(picks[i].slot), width: `${w(x)}%`, left: `${x < 0 ? zero - w(x) : zero}%` }} />
                <span style={x < 0 ? { right: `calc(${100 - zero + w(x)}% + 5px)` } : { left: `calc(${zero + w(x)}% + 5px)` }}>{x <= -0.05 ? "−" : ""}{fmt(Math.abs(x))}</span>
              </div>
            ))}
          </div>,
        ])}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- the season's numbers
function Season({ picks, stats, all }: { picks: Pick[]; stats: (StatPlayer | undefined)[]; all: StatPlayer[] }) {
  const [rate, setRate] = useStored<boolean>("cmp:per90", true);
  const t = useTip();
  const pos = [...new Set(picks.map((k) => k.p.pos))], kind = kindOf(pos);
  const peers = useMemo(() => peersOf(all, pos), [all, pos.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="cmp-section">
      <div className="cmp-head"><h2>This season, stat by stat</h2>
        <span className="seg"><button className={rate ? "on" : ""} onClick={() => setRate(true)}>Per 90</button><button className={!rate ? "on" : ""} onClick={() => setRate(false)}>Total</button></span>
      </div>
      <p className="sub">The best of these players is underlined. {rate && "Clean sheets, matches, penalties, starts, minutes and cards stay as totals. "}<NoteRef n={4} label="Sources" /></p>
      <div className="cmp-stats" style={{ "--n": picks.length } as CSSProperties}>
        <div className="r1 top"><span />{picks.map((k) => <span key={k.p.id} className="v" title={k.p.name}><Mark slot={k.slot} /> {k.p.name}</span>)}<span className="strip muted" style={{ display: undefined, paddingLeft: 12 }}>Worst to best of all {and(pos.map((x) => PLURAL[x]))}</span></div>
        {ROWS[kind].map(([g, keys]) => (
          <div key={g}>
            <div className="nav-label grp" style={{ margin: 0 }}>{g}</div>
            {keys.map((key) => {
              const m = measure(key, rate), s = rowSpots(stats, peers, m);
              const xs = s.map((q) => q.x).filter((x): x is number => x !== null);
              const best = xs.length > 1 && Math.min(...xs) !== Math.max(...xs) ? (m.low ? Math.min(...xs) : Math.max(...xs)) : null;
              return (
                <div key={key} className="r1" {...t.on(<>{lines(m.label, picks, (i) => <><b>{s[i].text}</b>{s[i].at !== null && <> · {ordinal(s[i].at!)}</>}</>)}<div className="muted" style={{ marginTop: 4 }}>{m.desc}</div></>)}>
                  <span>{m.label}</span>
                  {s.map((q, i) => <span key={picks[i].p.id} className="v"><span className={best !== null && q.x === best ? "best" : ""}>{q.text}</span></span>)}
                  <span className="strip">
                    <svg className="cmp-strip" aria-hidden="true">
                      <line x1="0" x2="100%" y1="11" y2="11" stroke="var(--line-strong)" /><line x1="50%" x2="50%" y1="6" y2="16" stroke="var(--faint)" />
                      {s.map((q, i) => q.at !== null && <svg key={picks[i].p.id} x={`${3 + 94 * q.at}%`} overflow="visible"><Dot slot={picks[i].slot} x={0} y={11} /></svg>)}
                    </svg>
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {stats.some((s) => !s) && <p className="faint" style={{ fontSize: 12.5 }}>No league minutes this season: {and(picks.filter((_, i) => !stats[i]).map((k) => k.p.name))}.</p>}
      {t.node}
    </section>
  );
}

// ---------------------------------------------------------------- the last six gameweeks
function Form({ picks, stats, through }: { picks: Pick[]; stats: (StatPlayer | undefined)[]; through: number }) {
  const { d } = useApp();
  const gws = [5, 4, 3, 2, 1, 0].map((x) => through - x).filter((g) => g > 0);
  if (!stats.some((s) => s?.recent?.length)) return null;
  return (
    <section className="cmp-section">
      <h2>Recent form</h2>
      <p className="sub">FPL points scored in the last {gws.length} gameweeks, with minutes played, and the expected goals and assists behind them.</p>
      <div className="cmp-table">
        <table>
          <thead><tr><th scope="col">Player</th>{gws.map((g) => <th key={g} scope="col">GW{g}</th>)}<th scope="col">Points</th><th scope="col">xG</th><th scope="col">xA</th></tr></thead>
          <tbody>
            {picks.map((k, i) => {
              const ms = (stats[i]?.recent ?? []).filter((m) => m.gw >= gws[0]);
              const sum = (f: (m: (typeof ms)[number]) => number) => ms.reduce((s, m) => s + f(m), 0);
              return (
                <tr key={k.p.id}>
                  <td><Who k={k} /></td>
                  {gws.map((g) => {
                    const m = ms.filter((x) => x.gw === g), pts = m.reduce((s, x) => s + x.pts, 0), mins = m.reduce((s, x) => s + x.mins, 0);
                    if (!mins) return <td key={g} className="faint">–</td>;
                    return <td key={g}><div className="fx num" style={tint(pts / 15)} title={m.map((x) => `${x.home ? "v" : "at"} ${d.teams.get(x.opp)?.name}: ${x.g} goals, ${x.a} assists, ${x.bonus} bonus`).join("; ")}><b>{pts}</b><small>{mins}′ {m.map((x) => (x.home ? "v " : "@ ") + d.teams.get(x.opp)?.short).join(", ")}</small></div></td>;
                  })}
                  <td className="num"><b>{sum((m) => m.pts)}</b></td><td className="num">{sum((m) => m.xg).toFixed(2)}</td><td className="num">{sum((m) => m.xa).toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="faint" style={{ fontSize: 12.5, margin: "6px 0 0" }}>– did not play.</p>
    </section>
  );
}

function Shots({ picks, stats }: { picks: Pick[]; stats: (StatPlayer | undefined)[] }) {
  const has = picks.map((k, i) => ({ k, s: stats[i] })).filter((x) => x.s?.shots.length && x.k.p.pos !== "GKP");
  if (!has.length) return null;
  return (
    <section className="cmp-section">
      <h2>Where they shoot from</h2>
      <p className="sub">This season's shots, goal at the top. Bigger is a better chance, filled is a goal, a square is a penalty.</p>
      <div className="cmp-shots">
        {has.map(({ k, s }) => <div key={k.p.id}><div className="row" style={{ marginBottom: 6 }}><Who k={k} /><span className="muted">{s!.shots.length} shots</span></div><ShotMap shots={s!.shots} /></div>)}
      </div>
    </section>
  );
}
