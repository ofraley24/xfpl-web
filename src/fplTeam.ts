// Read-only import of an FPL team by its public team id, through the site's relay (/api/fpl/..., see functions/).
// The public endpoints show the squad as of the last deadline; transfers made since then are private to the owner.

export interface ImportedTeam {
  teamId: number;
  name: string;          // team name
  manager: string;
  gw: number;            // the gameweek whose picks were loaded
  squad: number[];       // FPL element ids in FPL's pick order (1-11 starters, 12-15 bench)
  missing: number[];     // picks not in this forecast (e.g. players who left the league)
  bankFpl: number;       // £m in the bank at that gameweek
  valueFpl: number;      // £m team value at that gameweek
  captain: number | null;
  vice: number | null;
  chip: string | null;
  freeHitReverted: boolean; // Free Hit played in `gw`: squad, bank and captain are the restored pre-Free-Hit ones
  importedAt: string;
  free?: number;            // free transfers for the next gameweek, from the public history (absent if it could not be read)
}

/** Why a saved import no longer matches the team on FPL, or null. `lockedGw` = the last gameweek whose deadline has passed. */
export function importStale(t: ImportedTeam, lockedGw: number): string | null {
  if (t.gw < lockedGw) return `This is your GW${t.gw} squad, and the GW${lockedGw} deadline has passed since`;
  // imports saved before 18 Dec 2026 kept the Free Hit squad itself
  if (t.chip === "freehit" && !t.freeHitReverted && t.gw > 1) return `This is your GW${t.gw} Free Hit squad, which FPL has since reverted`;
  return null;
}

async function get<T>(path: string): Promise<T> {
  const r = await fetch(`/api/fpl/${path}`);
  if (r.status === 404) throw new Error("not found — check the team id");
  if (!r.ok) throw new Error(`FPL returned ${r.status}`);
  return r.json() as Promise<T>;
}

interface Entry { id: number; name: string; player_first_name: string; player_last_name: string; current_event: number | null }
interface Picks {
  active_chip: string | null;
  entry_history: { event: number; bank: number; value: number };
  picks: { element: number; position: number; is_captain: boolean; is_vice_captain: boolean }[];
}

interface History {
  current: { event: number; event_transfers: number }[];
  chips: { name: string; event: number }[];
}

/** Free transfers available for the gameweek after the last one played: one a week, rolling over up to five. A Wildcard or
 *  Free Hit week leaves them as they were. */
export function freeTransfers(h: History): number {
  let ft = 1;   // the first gameweek's transfers are unlimited
  for (const w of h.current.slice(1)) {
    if (h.chips.some((c) => c.event === w.event && (c.name === "wildcard" || c.name === "freehit"))) continue;
    ft = Math.min(5, Math.max(0, ft - w.event_transfers) + 1);
  }
  return ft;
}

/** Load a team's squad from its latest gameweek. `known` = element ids present in the forecast. */
export async function importTeam(teamId: number, known: Set<number>): Promise<ImportedTeam> {
  const entry = await get<Entry>(`entry/${teamId}/`);
  const gw = entry.current_event;
  if (!gw) throw new Error("this team has not played a gameweek yet");
  let picks = await get<Picks>(`entry/${teamId}/event/${gw}/picks/`);
  // A Free Hit squad lasts one gameweek: FPL then restores the squad and bank from before it, i.e. the previous
  // gameweek's picks (transfers made ahead of the Free Hit deadline are reverted with it).
  const freeHit = picks.active_chip === "freehit" && gw > 1;
  if (freeHit) picks = { ...(await get<Picks>(`entry/${teamId}/event/${gw - 1}/picks/`)), active_chip: picks.active_chip };
  const free = await get<History>(`entry/${teamId}/history/`).then(freeTransfers).catch(() => undefined);
  const order = [...picks.picks].sort((a, b) => a.position - b.position);
  return {
    teamId,
    name: entry.name,
    manager: `${entry.player_first_name} ${entry.player_last_name}`.trim(),
    gw,
    squad: order.map((p) => p.element).filter((id) => known.has(id)),
    missing: order.map((p) => p.element).filter((id) => !known.has(id)),
    bankFpl: picks.entry_history.bank / 10,
    valueFpl: picks.entry_history.value / 10,
    captain: order.find((p) => p.is_captain)?.element ?? null,
    vice: order.find((p) => p.is_vice_captain)?.element ?? null,
    chip: picks.active_chip,
    freeHitReverted: freeHit,
    importedAt: new Date().toISOString(),
    free,
  };
}

export const FPL_TRANSFERS_URL = "https://fantasy.premierleague.com/transfers";
