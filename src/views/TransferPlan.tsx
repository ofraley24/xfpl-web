// My squad's transfer plan: the best sequence of transfers and chips over the next gameweeks (../strategy.ts), one row a week.
import { useEffect, useState } from "react";
import { CHIP_LABEL } from "../chips";
import { BUDGET, fmt, useApp } from "../data";
import { FPL_TRANSFERS_URL, type ImportedTeam } from "../fplTeam";
import { Pitch } from "../pitch";
import { ChipChoices, LockedMoves, PlanLength, spanOf, type Plan, type PlanWeek } from "../plan";
import { bestLineup } from "../squad";
import type { Player } from "../types";
import { FplLink } from "../ui";
import { PlayerChoices } from "./Chips";

const signed = (x: number) => `${x < 0 ? "−" : "+"}${fmt(Math.abs(x))}`;
const net = (weeks: PlanWeek[]) => weeks.reduce((s, w) => s + w.points - w.hit, 0);

export default function TransferPlan({ plan, squad, free, setFree, made, imported }:
  { plan: Plan; squad: Player[]; free: number; setFree: (n: number) => void; made: { out: Player; in: Player }[]; imported: ImportedTeam | null }) {
  const { d, excluded, bank, setBank, setSquad } = useApp();
  const cost = squad.reduce((s, p) => s + p.price, 0), money = Math.round(10 * (BUDGET + bank - cost)) / 10;
  const { weeks, gws, strategy } = plan;
  const [picked, setPicked] = useState(0);
  useEffect(() => setPicked(0), [strategy?.plan]);

  const beyond = Math.max(0, made.length - free);
  const held = gws.reduce((s, g) => s + bestLineup(squad, g, excluded).points, 0) - 4 * beyond;
  const gain = net(weeks) - held, fromChips = net(weeks) - net(plan.base);
  const moves = weeks.reduce((s, w) => s + w.in.length, 0), chips = weeks.filter((w) => w.chip);
  const shown = weeks[Math.min(picked, weeks.length - 1)];
  const span = spanOf(gws), name = (id: number) => d.byId.get(id)!.name;
  const now = weeks[0];
  // chips locked to a gameweek that the plan had to leave out
  const unplayed = weeks.length ? plan.slots.filter((s) => typeof plan.wants[s.key] === "number" && !weeks.some((w) => w.gw === plan.wants[s.key] && w.chip === s.chip)) : [];
  const chipSlot = (w: PlanWeek) => plan.slots.find((s) => s.chip === w.chip && w.gw >= s.from && w.gw <= s.to);
  const lockButton = (on: boolean, what: string, toggle: () => void) => (
    <button className={`lockbtn${on ? " on" : ""}`} aria-pressed={on} title={on ? `${what} is locked in. Press to let the planner decide.` : `Lock in ${what}, and plan around it`}
      onClick={(e) => { e.stopPropagation(); toggle(); }}>{on ? "Locked" : "Lock"}</button>
  );
  const apply = () => {
    // hold the Wildcard to this week, so that the plan made from the new squad still counts these moves as free
    const slot = now.chip === "wc" && chipSlot(now);
    if (slot) plan.setWant(slot.key, now.gw);
    setSquad(now.squad.map((p) => p.id));
  };

  return (
    <div className="panel">
      <h3>Transfer and chip plan, {span} <FplLink href={FPL_TRANSFERS_URL} title="Open Transfers on the FPL website" /></h3>
      <div className="row" style={{ gap: 18, margin: "10px 0 14px" }}>
        <PlanLength plan={plan} />
        <div className="row" style={{ gap: 6 }}><span className="muted">free transfers</span>
          <div className="seg">{[0, 1, 2, 3, 4, 5].map((k) => <button key={k} className={free === k ? "on" : ""} onClick={() => setFree(k)}>{k}</button>)}</div></div>
        <label className="row" style={{ gap: 6 }}><span className="muted">in the bank £</span>
          <input type="number" step={0.1} value={money} onChange={(e) => setBank(Math.round(10 * (Number(e.target.value) + cost - BUDGET)) / 10)} style={{ width: 70 }} /><span className="muted">m</span></label>
        <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={plan.hits} onChange={(e) => plan.setHits(e.target.checked)} /><span className="muted">allow −4 hits</span></label>
      </div>
      <ChipChoices plan={plan} imported={imported} />
      <LockedMoves plan={plan} squad={squad} />
      <PlayerChoices label="Choose players for a Wildcard or Free Hit" plan={plan} />
      {made.length > 0 && <p>Already changed: {made.map((m) => `${m.out.name} → ${m.in.name}`).join(", ")}.
        {now?.chip === "wc" ? " Your Wildcard covers these." : beyond > 0 && ` That is ${beyond} beyond your free transfers: −${4 * beyond}, counted in GW${gws[0]}.`}</p>}

      {!weeks.length ? (plan.failed ? <p className="note">The planner could not run in this browser.</p> : <p className="muted">{strategy ? "Fitting your chips to the transfers…" : "Planning…"}</p>) : <>
        {unplayed.length > 0 && <p className="bad">Left out of this plan: {unplayed.map((s) => `${CHIP_LABEL[s.chip]} in GW${plan.wants[s.key]}`).join(", ")}. It can't be combined with your other locks.</p>}
        <p>{moves === 0 && !chips.length ? "No transfer is worth making: hold your squad and save the free transfers."
          : moves === 0 && chips.every((w) => w.chip === "wc") ? "Your Wildcard squad is loaded, and no further move is worth making."
          : <><b className="num" style={{ color: "var(--accent)" }}>{signed(gain)} points</b> over {span} compared with no {made.length ? "more " : ""}transfers{chips.length ? " or chips" : ""}, hits included
            {chips.length > 0 && <>, <b className="num">{signed(fromChips)}</b> of it from playing {chips.map((w) => `your ${CHIP_LABEL[w.chip!]} in GW${w.gw}`).join(", ").replace(/, ([^,]*)$/, " and $1")}</>}.</>}</p>
        <div className="tablewrap">
          <table className="t plan">
            <thead><tr><th>GW</th><th>Moves</th><th className="r" title="Free transfers available before the week's moves">Free</th><th className="r" title="Best XI plus captain, with the week's chip, after any hit">xP</th></tr></thead>
            <tbody>{weeks.map((w, i) => (
              <tr key={w.gw} onClick={() => setPicked(i)} style={{ cursor: "pointer", background: shown === w ? "var(--accent-soft)" : undefined }}>
                <td><button className="linkish" aria-pressed={shown === w}>GW{w.gw}</button></td>
                <td style={{ whiteSpace: "normal" }}>
                  {w.chip && <div><b style={{ color: "var(--accent)" }}>{CHIP_LABEL[w.chip]}</b>
                    {w.chip === "wc" && <span className="muted"> {w.in.length ? `${w.in.length} changes` : "no more changes"}</span>}
                    {w.chip === "fh" && <span className="muted"> one-week squad</span>}
                    {w.chip === "tc" && <span className="muted"> {w.lineup.captain?.name}</span>}
                    {(() => { const s = chipSlot(w); if (!s) return null; const on = plan.wants[s.key] === w.gw; return lockButton(on, `${CHIP_LABEL[s.chip]} in GW${w.gw}`, () => plan.setWant(s.key, on ? "best" : w.gw)); })()}</div>}
                  {w.chip === "wc" ? plan.locks.filter((l) => l.lock.gw === w.gw && !l.problem).map(({ lock }) => <div key={lock.in}><span className="muted">including</span> {name(lock.out)} → <b>{name(lock.in)}</b>{lockButton(true, `${name(lock.out)} to ${name(lock.in)}`, () => plan.toggleLock(lock))}</div>)
                    : w.chip === "fh" ? null : w.in.length === 0 ? <span className="faint">{w.chip ? "no transfers" : "hold"}</span> : w.in.map((id, k) => {
                    const lock = { gw: w.gw, out: w.out[k], in: id };
                    return <div key={id}>{name(w.out[k])} → <b>{name(id)}</b>{lockButton(plan.isLocked(lock), `${name(w.out[k])} to ${name(id)}`, () => plan.toggleLock(lock))}</div>;
                  })}
                </td>
                <td className="r num">{w.free}</td>
                <td className="r num"><b>{fmt(w.points - w.hit)}</b>{w.hit > 0 && <div className="faint" style={{ fontSize: 11.5 }}>incl. −{w.hit}</div>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {now.in.length > 0 && <button className="btn primary" style={{ margin: "14px 0" }} onClick={apply}>{now.chip === "wc" ? `Load the GW${now.gw} Wildcard into my squad` : `Apply the GW${now.gw} transfers to my squad`}</button>}
        {shown && moves + chips.length > 0 && <div style={{ maxWidth: 720, marginTop: 8 }}><Pitch lineup={shown.lineup} triple={shown.chip === "tc"} fresh={newIn(shown)}
          caption={weekCaption(shown)} /></div>}
      </>}
    </div>
  );
}

/** The players new in a week of the plan: its transfers, or on a Free Hit everyone you do not own. */
export const newIn = (w: PlanWeek) => new Set(w.chip === "fh" ? w.played.filter((p) => !w.squad.includes(p)).map((p) => p.id) : w.in);
export const weekCaption = (w: PlanWeek) => `GW${w.gw}${w.chip ? ` with ${CHIP_LABEL[w.chip]}` : ""}: ${fmt(w.points - w.hit)} expected points${w.hit ? ` after a −${w.hit} hit` : ""}`;
