// Player props: one event at a time, as a ranked bar chart. Goals and assists of the next gameweek carry the betting odds
// (player_odds.json, xFPL/pipeline/player_odds.py) when the file is there; the page works without it.
import { Fragment, useMemo, useState } from "react";
import { fixtureKey, POSITIONS, useApp, useStored } from "../data";
import { useJson } from "../evidence";
import type { Player, PlayerFixture, Pos, Probs } from "../types";
import { Notes, PosChip, StatusChip } from "../ui";

type Key = keyof Probs;
interface Ev { k: Key; label: string; title: string; not?: Pos[] }
const EVENTS: Ev[] = [
  { k: "g", label: "Goal", title: "Chance of scoring" },
  { k: "a", label: "Assist", title: "Chance of an assist" },
  { k: "cs", label: "Clean sheet", title: "Chance of a clean sheet with 60+ minutes played", not: ["FWD"] },
  { k: "dc", label: "Def. contribution", title: "Chance of the 2 points: 10 actions for defenders, 12 for others", not: ["GKP"] },
  { k: "b", label: "Bonus", title: "Chance of at least one bonus point" },
  { k: "sv", label: "Saves", title: "Chance of 3 or more saves", not: ["DEF", "MID", "FWD"] },
  { k: "yc", label: "Yellow card", title: "Chance of a yellow card" },
];
const DETAIL: Ev[] = [EVENTS[0], { k: "g2", label: "2+ goals", title: "" }, ...EVENTS.slice(1, 5), { k: "b3", label: "3 bonus", title: "" }, ...EVENTS.slice(5)];
const PAGE = 20;

interface OddsFile { gw: number; as_of: string; players: Record<string, { g?: number; a?: number }> }
interface Row { p: Player; fx: PlayerFixture[]; probs: Probs; odds: { g?: number; a?: number } }

const pct = (v: number) => (v >= 0.995 ? ">99%" : v < 0.005 ? "<1%" : `${Math.round(100 * v)}%`);
const applies = (e: Ev, p: Player) => !e.not?.includes(p.pos);
const atLeastOnce = (v: number[]) => 1 - v.reduce((s, x) => s * (1 - x), 1);

/** The odds are for a player who starts. In the full model, weight them as our own chances are: by our chance of starting, and of
 *  coming on, with the model's own ratio between a substitute's chance and a starter's. */
function oddsFor(o: number | undefined, f: PlayerFixture, k: "g" | "a", full: boolean) {
  if (o === undefined || !full) return o;
  const ps = f.p_start ?? 1, pb = f.p_sub ?? 0, sub = f.probs_sub?.[k] ?? 0;
  const start = ps > 0 ? ((f.probs?.[k] ?? 0) - pb * sub) / ps : 0;   // the view's chances are already weighted: undo that
  return o * (ps + pb * (start > 0.001 ? Math.min(1, sub / start) : 0.4));
}

export default function Events() {
  const { d, excluded, mode, openPlayer } = useApp();
  const { v: odds } = useJson<OddsFile>("/data/player_odds.json");
  const [gw, setGw] = useState(d.gws[0]);
  const [key, setKey] = useStored<Key>("ev:event", "g");
  const [pos, setPos] = useStored<Pos | "ALL">("ev:pos", "ALL");
  const [team, setTeam] = useStored<number>("ev:team", 0);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const ev = EVENTS.find((e) => e.k === key) ?? EVENTS[0], full = mode === "full";
  const posOk = POSITIONS.filter((x) => !ev.not?.includes(x)), usePos = pos !== "ALL" && posOk.includes(pos) ? pos : "ALL";

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const out: Row[] = [];
    for (const p of d.players) {
      if (!applies(ev, p) || (usePos !== "ALL" && p.pos !== usePos) || (team && p.team !== team) || (s && !p.name.toLowerCase().includes(s) && !p.full_name?.toLowerCase().includes(s))) continue;
      const fx = p.fixtures.filter((f) => f.gw === gw && !excluded.has(fixtureKey(p.id, f.fixture)) && f.probs);
      // "if he starts" would rank reserves among the regulars: show them only when searched for
      if (!fx.length || (!full && !s && !fx.some((f) => f.xi))) continue;
      const probs = Object.fromEntries(DETAIL.map((e) => [e.k, atLeastOnce(fx.map((f) => f.probs![e.k] ?? 0))])) as unknown as Probs;
      const o: Row["odds"] = {};
      if (odds?.gw === gw) for (const k of ["g", "a"] as const) {
        const v = fx.map((f) => oddsFor(odds.players?.[`${p.id}:${f.fixture}`]?.[k], f, k, full));
        if (v.every((x): x is number => x !== undefined)) o[k] = atLeastOnce(v);
      }
      out.push({ p, fx, probs, odds: o });
    }
    return out.sort((a, b) => b.probs[ev.k] - a.probs[ev.k]);
  }, [d, gw, ev, usePos, team, q, excluded, odds, full]);

  if (!d.players.some((p) => p.fixtures.some((f) => f.probs))) return <div className="panel">This forecast has no event chances yet.</div>;
  const ok = ev.k === "g" || ev.k === "a" ? ev.k : null, withOdds = !!ok && rows.some((r) => r.odds[ok] !== undefined);
  const shown = rows.slice(0, limit), max = Math.max(0.05, ...shown.flatMap((r) => [r.probs[ev.k], (ok && r.odds[ok]) || 0]));
  const opp = (r: Row) => r.fx.map((f) => `${d.teams.get(f.opp)?.short} (${f.home ? "H" : "A"})`).join(", ");
  const reset = () => { setLimit(PAGE); setOpen(null); };
  return (
    <div className="props">
      <div className="seg events" aria-label="Event">{EVENTS.map((e) => <button key={e.k} className={ev.k === e.k ? "on" : ""} onClick={() => { setKey(e.k); reset(); }}>{e.label}</button>)}</div>
      <div className="row" style={{ marginTop: 12, gap: 16 }}>
        <select aria-label="Gameweek" value={gw} onChange={(e) => { setGw(Number(e.target.value)); reset(); }}>{d.gws.map((g) => <option key={g} value={g}>Gameweek {g}</option>)}</select>
        {posOk.length > 1 && <select aria-label="Position" value={usePos} onChange={(e) => { setPos(e.target.value as Pos | "ALL"); reset(); }}>
          <option value="ALL">All positions</option>{posOk.map((x) => <option key={x} value={x}>{{ GKP: "Goalkeepers", DEF: "Defenders", MID: "Midfielders", FWD: "Forwards" }[x]}</option>)}</select>}
        <select aria-label="Team" value={team} onChange={(e) => { setTeam(Number(e.target.value)); reset(); }}>
          <option value={0}>All teams</option>{[...d.teams.values()].sort((a, b) => a.name.localeCompare(b.name)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <input type="text" aria-label="Find a player" placeholder="Find a player…" value={q} onChange={(e) => { setQ(e.target.value); reset(); }} />
      </div>
      <div className="row" style={{ justifyContent: "space-between", margin: "18px 0 6px" }}>
        <span className="muted">{ev.title}{full ? "" : ", if he starts"}</span>
        {withOdds && <div className="legend" style={{ margin: 0, fontSize: 13 }}><span><i className="dotkey" style={{ background: "var(--accent)" }} />Our model</span><span><i className="oddskey" />Betting odds</span></div>}
      </div>
      <div className="pbars">
        {shown.map((r, i) => {
          const v = r.probs[ev.k], o = ok ? r.odds[ok] : undefined, on = open === r.p.id;
          return (
            <Fragment key={r.p.id}>
              <button className={`pbar${withOdds ? " two" : ""}${on ? " on" : ""}`} aria-expanded={on} onClick={() => setOpen(on ? null : r.p.id)}>
                <span className="rank">{i + 1}</span>
                <span className="who"><PosChip pos={r.p.pos} /><b>{r.p.name}</b><StatusChip p={r.p} /><span className="faint">{opp(r)}</span></span>
                <span className="track"><i style={{ width: `${(100 * v) / max}%` }} />{o !== undefined && <em style={{ left: `${(100 * o) / max}%` }} />}</span>
                <b className="val">{pct(v)}</b>
                {withOdds && <span className="odds">{o === undefined ? "–" : pct(o)}</span>}
              </button>
              {on && (
                <div className="pmore">
                  {DETAIL.filter((e) => applies(e, r.p)).map((e) => {
                    const w = r.probs[e.k], x = e.k === "g" || e.k === "a" ? r.odds[e.k] : undefined;
                    return <div key={e.k}><span>{e.label}</span><span className="track"><i style={{ width: `${100 * w}%` }} />{x !== undefined && <em style={{ left: `${100 * x}%` }} />}</span><b>{pct(w)}</b></div>;
                  })}
                  <button className="btn" onClick={() => openPlayer(r.p.id)}>Player details</button>
                </div>
              )}
            </Fragment>
          );
        })}
        {!rows.length && <p className="muted">No players match.</p>}
      </div>
      {rows.length > limit && <div style={{ marginTop: 14 }}><button className="btn" onClick={() => setLimit((l) => l + PAGE)}>Show {Math.min(PAGE, rows.length - limit)} more</button></div>}
      <Notes>
        <li>{full ? "Chances include the risk that a player is benched or rested." : "Chances assume the player starts. The full model includes the risk of being benched or rested."}</li>
        {withOdds && <li>Betting odds: the average of the available bookmakers on {new Date(odds!.as_of).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}, with their margin removed. They are read as the chance if the player starts{full ? ", then weighted by our chance of playing" : ""}. Bookmakers may credit assists differently from FPL.</li>}
        {rows.some((r) => r.fx.length > 1) && <li>For two matches in a gameweek, the chance is of at least once.</li>}
      </Notes>
    </div>
  );
}
