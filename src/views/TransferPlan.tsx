// My squad's transfer plan: the best sequence of transfers over the next gameweeks (../sequence.ts), one row a week.
import { useEffect, useMemo, useState } from "react";
import { BUDGET, fmt, gwXp, useApp, useStored } from "../data";
import { FPL_TRANSFERS_URL } from "../fplTeam";
import { Pitch } from "../pitch";
import type { SeqInput, SeqPlan } from "../sequence";
import { bestLineup } from "../squad";
import type { Player } from "../types";
import { FplLink } from "../ui";

const POS = { GKP: 0, DEF: 1, MID: 2, FWD: 3 } as const;
const fit = (p: Player) => p.status === "a" || (p.status === "d" && (p.chance_next ?? 0) >= 75);

/** Plans in a worker; null while planning. */
function useSequence(input: SeqInput): SeqPlan | "failed" | null {
  const [plan, setPlan] = useState<SeqPlan | "failed" | null>(null);
  useEffect(() => {
    setPlan(null);
    let w: Worker | null = null;
    const t = setTimeout(() => {   // wait for a run of clicks to end
      w = new Worker(new URL("../sequence.worker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<SeqPlan>) => { setPlan(e.data); w?.terminate(); };
      w.onerror = () => { setPlan("failed"); w?.terminate(); };
      w.postMessage(input);
    }, 250);
    return () => { clearTimeout(t); w?.terminate(); };
  }, [input]);
  return plan;
}

export default function TransferPlan({ squad, open, free, setFree, made }:
  { squad: Player[]; open: number[]; free: number; setFree: (n: number) => void; made: { out: Player; in: Player }[] }) {
  const { d, excluded, bank, setBank, setSquad } = useApp();
  const lengths = [...new Set([1, 3, 5, 8].map((n) => Math.min(n, open.length)))];
  const [stored, setLength] = useStored<number>("tf:window", 5);
  const n = lengths.includes(stored) ? stored : lengths[lengths.length - 1];
  const [hits, setHits] = useStored<boolean>("tp:hits", true);
  const gws = useMemo(() => open.slice(0, n), [open, n]);
  const cost = squad.reduce((s, p) => s + p.price, 0), money = Math.round(10 * (BUDGET + bank - cost)) / 10;
  const freeLeft = Math.max(0, free - made.length);
  const squadKey = squad.map((p) => p.id).join();

  const input = useMemo<SeqInput>(() => ({
    players: d.players.map((p) => ({ id: p.id, pos: POS[p.pos], team: p.team, price: Math.round(10 * p.price),
      buy: fit(p) && p.fixtures.some((f) => gws.includes(f.gw) && f.xi), ev: gws.map((g) => gwXp(p, g, excluded)) })),
    squad: squad.map((p) => p.id), bank: Math.round(10 * money), free: freeLeft, hits, benchWeight: 0.1, freeValue: 1,
  }), [d, gws, excluded, squadKey, money, freeLeft, hits]); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = useSequence(input);
  const [picked, setPicked] = useState(0);
  useEffect(() => setPicked(0), [input]);

  const weeks = useMemo(() => (!plan || plan === "failed" ? [] : plan.weeks.map((w, i) => {
    const sq = w.squad.map((id) => d.byId.get(id)!);
    return { ...w, gw: gws[i], players: sq, lineup: bestLineup(sq, gws[i], excluded) };
  })), [plan]); // eslint-disable-line react-hooks/exhaustive-deps
  const gain = weeks.reduce((s, w) => s + w.lineup.points - w.hit - bestLineup(squad, w.gw, excluded).points, 0);
  const moves = weeks.reduce((s, w) => s + w.in.length, 0);
  const shown = weeks[Math.min(picked, weeks.length - 1)];
  const span = gws.length === 1 ? `GW${gws[0]}` : `GW${gws[0]}–${gws[gws.length - 1]}`;
  const name = (id: number) => d.byId.get(id)!.name;

  return (
    <div className="panel">
      <h3>Transfer plan, {span} <FplLink href={FPL_TRANSFERS_URL} title="Open Transfers on the FPL website" /></h3>
      <div className="row" style={{ gap: 18, margin: "10px 0 14px" }}>
        <div className="seg" aria-label="Gameweeks to plan">{lengths.map((k) => <button key={k} className={n === k ? "on" : ""} onClick={() => setLength(k)}>{k === 1 ? "next GW" : `${k} GWs`}</button>)}</div>
        <div className="row" style={{ gap: 6 }}><span className="muted">free transfers</span>
          <div className="seg">{[0, 1, 2, 3, 4, 5].map((k) => <button key={k} className={free === k ? "on" : ""} onClick={() => setFree(k)}>{k}</button>)}</div></div>
        <label className="row" style={{ gap: 6 }}><span className="muted">in the bank £</span>
          <input type="number" step={0.1} value={money} onChange={(e) => setBank(Math.round(10 * (Number(e.target.value) + cost - BUDGET)) / 10)} style={{ width: 70 }} /><span className="muted">m</span></label>
        <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={hits} onChange={(e) => setHits(e.target.checked)} /><span className="muted">allow −4 hits</span></label>
      </div>
      {made.length > 0 && <p>Already changed: {made.map((m) => `${m.out.name} → ${m.in.name}`).join(", ")}.
        {made.length > free && ` That is ${made.length - free} beyond your free transfers (−${4 * (made.length - free)}).`}</p>}

      {plan === null ? <p className="muted">Planning…</p> : plan === "failed" ? <p className="note">The planner could not run in this browser.</p> : <>
        <p>{moves === 0 ? "No transfer is worth making: hold your squad and save the free transfers."
          : <><b className="num" style={{ color: "var(--accent)" }}>{gain >= 0 ? "+" : "−"}{fmt(Math.abs(gain))} points</b> over {span} compared with no transfers.</>}</p>
        <div className="tablewrap">
          <table className="t plan">
            <thead><tr><th>GW</th><th>Transfers</th><th className="r" title="Free transfers available before the week's moves">Free</th><th className="r" title="Best XI plus captain, after any hit">xP</th></tr></thead>
            <tbody>{weeks.map((w, i) => (
              <tr key={w.gw} onClick={() => setPicked(i)} style={{ cursor: "pointer", background: shown === w ? "var(--accent-soft)" : undefined }}>
                <td><button className="linkish" aria-pressed={shown === w}>GW{w.gw}</button></td>
                <td style={{ whiteSpace: "normal" }}>{w.in.length === 0 ? <span className="faint">hold</span> : w.in.map((id, k) => <div key={id}>{name(w.out[k])} → <b>{name(id)}</b></div>)}</td>
                <td className="r num">{w.free}</td>
                <td className="r num"><b>{fmt(w.lineup.points - w.hit)}</b>{w.hit > 0 && <div className="faint" style={{ fontSize: 11.5 }}>incl. −{w.hit}</div>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {weeks[0]?.in.length > 0 && (
          <button className="btn primary" style={{ margin: "14px 0" }} onClick={() => setSquad(weeks[0].squad)}>Apply the GW{weeks[0].gw} transfers to my squad</button>
        )}
        {shown && moves > 0 && <div style={{ maxWidth: 720, marginTop: 8 }}><Pitch lineup={shown.lineup} fresh={new Set(shown.in)} /></div>}
      </>}
    </div>
  );
}
