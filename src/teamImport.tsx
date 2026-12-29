// Importing an FPL team by its public id: shared by My squad's import panel and the Overview's team box.
import { useState } from "react";
import { BUDGET, useApp } from "./data";
import { importTeam, type ImportedTeam } from "./fplTeam";

/** The page keeps the saved import and its free transfers ("fpl:import", "fpl:free") and passes their setters. */
export function useTeamImport(setImported: (t: ImportedTeam) => void, setFree: (n: number) => void) {
  const { d, setSquad, setBank } = useApp();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  /** Load the team and make it the squad; true when it worked. */
  const run = async (id: string) => {
    const n = Number(id.trim());
    if (!Number.isInteger(n) || n <= 0) { setErr("A team id is a whole number, e.g. 1234567"); return false; }
    setBusy(true); setErr(null);
    try {
      const t = await importTeam(n, new Set(d.byId.keys()));
      setImported(t);
      if (t.free != null) setFree(t.free);
      setSquad(t.squad);
      // budget = what the squad costs now + the money in the bank (selling prices are private, so current prices are used)
      const cost = t.squad.reduce((s, pid) => s + (d.byId.get(pid)?.price ?? 0), 0);
      setBank(Math.round((cost + t.bankFpl - BUDGET) * 10) / 10);
      return true;
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(m.startsWith("FPL returned") ? "FPL isn't answering right now. It often closes for a while after a deadline, so try again later." : m);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, err, setErr, run };
}
