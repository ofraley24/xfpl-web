import { useEffect, useMemo, useState } from "react";
import { forgetStored, openGws, useApp, useStored, type Derived } from "../data";
import { chipsPlayed, importStale, type ImportedTeam } from "../fplTeam";
import { usePlan } from "../plan";
import { squadProblems } from "../squad";
import { useTeamImport } from "../teamImport";
import { Notes, TabPanel, Tabs, useTab } from "../ui";
import ChipGuide from "./ChipGuide";
import { ChipTable, SquadBuilder } from "./Chips";
import LivePanel from "./Live";
import SquadPitch from "./SquadPitch";
import TransferPlan from "./TransferPlan";

const TABS = [
  { id: "squad", label: "Squad & best XI" },
  { id: "transfers", label: "Transfers & chips" },
  { id: "live", label: "Live" },
] as const;

/** Is a match of the published forecast's gameweeks being played now (by its kick-off time)? */
const matchInPlay = (d: Derived, now = Date.now()) =>
  d.fc.fixtures.some((f) => { const ko = new Date(f.kickoff).getTime(); return ko <= now && now <= ko + 130 * 60_000; });

type Tab = (typeof TABS)[number]["id"];

/** All that is kept about your team besides the squad and its budget: the import, free transfers, chip choices, locked-in
 *  transfers, your own XIs and the mini-league. Display settings and the players to always or never pick are not the team's. */
const TEAM_KEYS = ["fpl:import", "fpl:free", "chip:want", "plan:locks", "squad:bench", "live:league"];

/** My squad. Forgetting the team empties the squad and starts the page afresh, so nothing of it stays on screen. */
export default function Squad() {
  const { setSquad, setBank } = useApp();
  const [round, setRound] = useState(0);
  const forget = () => { forgetStored(TEAM_KEYS); setSquad([]); setBank(0); setRound((r) => r + 1); };
  return <SquadPage key={round} forget={forget} />;
}

function SquadPage({ forget }: { forget: () => void }) {
  const { d, official, squad: ids, bank } = useApp();
  const squad = useMemo(() => ids.map((id) => d.byId.get(id)!).filter(Boolean), [ids, d]);
  // only gameweeks that can still be changed: a locked one stays in the forecast file until the next forecast
  const open = useMemo(() => openGws(d), [d]);
  const problems = squadProblems(squad, bank);
  const [imported, setImported] = useStored<ImportedTeam | null>("fpl:import", null);
  const [free, setFree] = useStored<number>("fpl:free", 1);
  // changes since the import, sale and buy paired by position: they use up free transfers
  const made = useMemo(() => {
    if (!imported) return [];
    const ins = squad.filter((p) => !imported.squad.includes(p.id));
    return imported.squad.filter((id) => !ids.includes(id)).map((id) => d.byId.get(id)).flatMap((out) => {
      const k = ins.findIndex((p) => p.pos === out?.pos);
      return out && k >= 0 ? [{ out, in: ins.splice(k, 1)[0] }] : [];
    });
  }, [imported, squad, ids, d]);

  // an import saved before the site read the chips: fetch them once
  const noChips = imported && !imported.chips ? imported.teamId : null;
  useEffect(() => {
    if (noChips === null) return;
    let on = true;
    chipsPlayed(noChips).then((chips) => { if (on) setImported((t) => (t?.teamId === noChips ? { ...t, chips } : t)); }).catch(() => {});
    return () => { on = false; };
  }, [noChips]); // eslint-disable-line react-hooks/exhaustive-deps

  const matchOn = useMemo(() => matchInPlay(official), [official]);
  const [tab, setTab] = useTab<Tab>(["squad", "transfers", "live"], () => (imported && matchOn ? "live" : squad.length === 15 ? "transfers" : "squad"));
  // the live tab stays loaded once opened, so coming back to it does not fetch the whole league again
  const [liveOpened, setLiveOpened] = useState(tab === "live");
  useEffect(() => { if (tab === "live") setLiveOpened(true); }, [tab]);
  const needSquad = squad.length < 15 ? "Import your team above, or pick 15 players under Squad & best XI."
    : problems.length ? `Fix your squad first: ${problems.join(" · ")}.` : null;
  const plan = usePlan({ squad: needSquad ? null : squad, open, free, made: made.length, imported });

  return (
    <div className="grid">
      <div className="panel">
        <h2>My squad</h2>
        <ImportPanel imported={imported} setImported={setImported} setFree={setFree} forget={forget} lockedGw={open[0] - 1} />
      </div>

      <Tabs label="My squad" value={tab} onChange={setTab}
        tabs={TABS.map((t) => (t.id === "live" && matchOn ? { ...t, label: <>Live<span className="tab-dot" title="Matches are being played" /></> } : t))} />

      <TabPanel id={tab}>
        {tab === "squad" && <SquadPitch squad={squad} open={open} plan={plan} />}
        {tab === "transfers" && (needSquad ? <><p className="note">{needSquad}</p><SquadBuilder open={open} plan={plan} /></>
          : <><TransferPlan plan={plan} squad={squad} free={free} setFree={setFree} made={made} imported={imported} /><ChipTable plan={plan} /></>)}
        {tab === "transfers" && <ChipGuide open={open} />}
        {imported && liveOpened && <div hidden={tab !== "live"}><LivePanel key={imported.teamId} teamId={imported.teamId} /></div>}
        {!imported && tab === "live" && <p className="note">Import your team above to follow its live score, projected final score and mini-league.</p>}
      </TabPanel>

      {tab === "squad" && (
        <Notes>
          <li>The best XI and captain are picked each gameweek from expected points. Drag a player onto another to swap them, or tap one and
            then the other. Your own XI is kept for that gameweek in this browser; transfers and chips always use the best XI.</li>
          <li>“After planned moves” shows the squad you would have in each gameweek if you follow Transfers & chips. After the
            plan's last gameweek the squad is held.</li>
          <li>An import is your squad as of the last deadline: FPL keeps later transfers private, so make those here.</li>
        </Notes>
      )}
      {tab === "transfers" && (
        <Notes>
          <li>The plan picks which transfers to make in which gameweek. Each week counts your best XI and captain, plus a tenth of the
            bench's points, less 4 for every transfer beyond your free ones. Unused free transfers roll over, up to five; one left at
            the end counts as a point.</li>
          <li>It buys only fit, probable starters, and uses current prices for buying and selling. Later weeks are less certain: expect
            the plan to change with each forecast, and act on the first week only.</li>
          <li>Transfers and chips are planned together: the plan stops buying for the gameweeks a Wildcard or Free Hit replaces, and builds a bench
            for a Bench Boost. A chip about to expire is played where it helps most; one that lasts beyond the plan is saved unless you say
            otherwise, because a better gameweek may still come. A Wildcard or Free Hit keeps your free transfers.</li>
          <li>Lock in any transfer or chip you have decided on, from the plan itself or under “Lock in transfers”. The planner makes it in that gameweek
            whatever it costs, keeps the player you bought, and plans everything else around it.</li>
          <li>Free Hit is the best 15 for one gameweek. Wildcard is a 15 to keep, picked for the best XI and captain in each gameweek left in
            the plan. Both use fit, probable starters, within your squad's value plus the bank at current prices.</li>
          <li>The chips you have used are read from your FPL history on import. A chip you have already activated for the next deadline is private
            to you, so choose its gameweek yourself.</li>
          <li>The free transfers are worked out from your FPL history on import. Correct them if they are wrong.</li>
        </Notes>
      )}
      {tab === "live" && (
        <Notes>
          <li>Bonus marked ~ follows the live bonus-points ranking and can change until FPL confirms it. Automatic substitutions are made
            only once certain, when all of the absent starter's matches are over.</li>
          <li>The projected score adds the pre-deadline forecast's expected points for the minutes left. It ignores substitutions that may
            still happen and treats players as independent, so it is a guide. The overall rank is FPL's own, updated a few times an hour.</li>
        </Notes>
      )}
    </div>
  );
}

/** Import an FPL team by its public id (read-only, as of the last deadline). */
function ImportPanel({ imported, setImported, setFree, forget, lockedGw }: { imported: ImportedTeam | null; setImported: (t: ImportedTeam | null) => void; setFree: (n: number) => void; forget: () => void; lockedGw: number }) {
  const { d, squad } = useApp();
  const [id, setId] = useState(imported ? String(imported.teamId) : "");
  const [editing, setEditing] = useState(false);
  const { busy, err, setErr, run: load } = useTeamImport(setImported, setFree);
  const run = async () => { if (await load(id)) setEditing(false); };
  const stale = imported && importStale(imported, lockedGw);
  const names = (ids: number[]) => ids.map((x) => d.byId.get(x)?.name ?? `#${x}`).join(", ");
  if (imported && !editing) return (
    <div>
      <div className="row" style={{ gap: 8 }}>
        <b>{imported.name}</b>
        <button className="btn small" onClick={run} disabled={busy}>{busy ? "Importing…" : "Re-import"}</button>
        <button className="btn small" onClick={() => setEditing(true)}>Change team</button>
        {err && <span style={{ color: "var(--bad)" }}>{err}</span>}
      </div>
      {imported.missing.length > 0 && <p className="sub" style={{ margin: "6px 0 0", fontSize: 13 }}>Not in this forecast: {names(imported.missing)}.</p>}
      {stale ? <p className="note" style={{ margin: "8px 0 0" }}>{stale}. Press <b>Re-import</b> to update it; just after a deadline FPL can take an hour to show the new squad.</p>
        : imported.freeHitReverted && <p className="faint" style={{ margin: "4px 0 0", fontSize: 12.5 }}>You played a Free Hit in GW{imported.gw}, so this is the squad you get back.</p>}
    </div>
  );
  return (
    <div>
      <p className="sub">Import your team to plan its transfers and chips. No password needed.</p>
      <div className="row">
        <input type="text" inputMode="numeric" placeholder="Your FPL team id" aria-label="Your FPL team id" value={id} onChange={(e) => setId(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && run()} style={{ width: 170 }} />
        <button className="btn primary" onClick={run} disabled={busy}>{busy ? "Importing…" : "Import my team"}</button>
        {imported && <button className="btn small" onClick={() => { setEditing(false); setErr(null); setId(String(imported.teamId)); }}>Cancel</button>}
        {(imported || squad.length > 0) && <button className="btn small" onClick={forget}>{imported ? "Forget team" : "Clear squad"}</button>}
        {err && <span style={{ color: "var(--bad)" }}>{err}</span>}
      </div>
      <p className="faint" style={{ margin: "8px 0 0", fontSize: 12 }}>The number in the address of your FPL Points page: fantasy.premierleague.com/entry/<b>1234567</b>/event/…</p>
    </div>
  );
}
