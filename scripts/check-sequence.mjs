// Compares the transfer-sequence search (src/sequence.ts) with the exact optimum, on random but plausible squads.
//   node scripts/check-sequence.mjs <out.json> [squads] [weeks]      writes the problems and the search's answers
//   node scripts/check-sequence.mjs <out.json> [squads] [weeks] locks    with one to three random transfers locked in
//   python scripts/check-sequence.py <out.json>                      solves them exactly and prints the gaps (needs scipy >= 1.9)
import { readFileSync, writeFileSync } from "node:fs";
import { loadTs } from "./load-ts.mjs";

const { planSequence } = await loadTs("src/sequence.ts");

const [out, N = "12", WEEKS = "5", LOCKS] = process.argv.slice(2);
const fc = JSON.parse(readFileSync("public/data/forecast.json", "utf8"));
const first = fc.deadline_gw + 1, gws = Array.from({ length: Number(WEEKS) }, (_, i) => first + i);
const POS = { GKP: 0, DEF: 1, MID: 2, FWD: 3 }, SHAPE = [2, 5, 5, 3];
const players = fc.players.map((p) => ({
  id: p.id, pos: POS[p.pos], team: p.team, price: Math.round(10 * p.price),
  buy: (p.status === "a" || (p.status === "d" && (p.chance_next ?? 0) >= 75)) && p.fixtures.some((f) => gws.includes(f.gw) && f.xi),
  ev: gws.map((g) => p.fixtures.filter((f) => f.gw === g).reduce((s, f) => s + (f.full?.xp ?? f.xp), 0)),
  own: p.own,
}));
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
function randomSquad() {   // drawn by ownership, at most 3 a club, £95-100m
  for (;;) {
    const sq = [], clubs = {};
    for (let pos = 0; pos < 4; pos++) while (sq.filter((p) => p.pos === pos).length < SHAPE[pos]) {
      const c = players.filter((p) => p.pos === pos && !sq.includes(p) && (clubs[p.team] ?? 0) < 3);
      let r = rnd() * c.reduce((s, p) => s + p.own + 0.3, 0);
      const p = c.find((x) => (r -= x.own + 0.3) <= 0);
      sq.push(p); clubs[p.team] = (clubs[p.team] ?? 0) + 1;
    }
    const cost = sq.reduce((s, p) => s + p.price, 0);
    if (cost >= 950 && cost <= 1000) return { squad: sq.map((p) => p.id), bank: 1000 - cost };
  }
}
const byId = new Map(players.map((p) => [p.id, p]));
/** One to three moves a manager might insist on: a popular buyable player of the same position, up to £2.0m dearer, in any week. */
function randomLocks(squad) {
  const locks = gws.map(() => []), used = new Set(squad);
  for (let n = 1 + Math.floor(3 * rnd()); n > 0; n--) {
    const out = byId.get(squad[Math.floor(15 * rnd())]), c = players.filter((p) => p.pos === out.pos && p.buy && !used.has(p.id) && p.price <= out.price + 20 && p.own > 2);
    if (!c.length || locks.flat().some((m) => m.out === out.id)) continue;
    const p = c[Math.floor(c.length * rnd())];
    used.add(p.id);
    locks[Math.floor(gws.length * rnd())].push({ out: out.id, in: p.id });
  }
  return locks;
}
const cases = [];
for (let i = 0; i < Number(N); i++) {
  const input = { ...randomSquad(), free: 1 + (i % 4), hits: true, benchWeight: 0.1, freeValue: 1 };
  if (LOCKS) input.locks = randomLocks(input.squad);
  const t = performance.now();
  const plan = planSequence({ players, ...input });
  cases.push({ input, plan, ms: Math.round(performance.now() - t) });
  console.log(i, "free", input.free, "objective", plan.objective.toFixed(2), `${cases[i].ms} ms`, plan.weeks.map((w) => w.in.length).join("/"), LOCKS ? `locked ${input.locks.map((l) => l.length).join("/")}` : "", plan.failed ?? "");
  (input.locks ?? []).forEach((l, w) => l.forEach((m) => { if (plan.weeks[w] && plan.weeks[w].out.indexOf(m.out) !== plan.weeks[w].in.indexOf(m.in)) throw new Error("a locked move is missing"); }));
}
writeFileSync(out, JSON.stringify({ players, cases }));
