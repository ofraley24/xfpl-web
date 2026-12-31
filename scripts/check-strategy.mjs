// Checks the joint chip and transfer plan (src/strategy.ts) on random squads: every plan is legal, its points add up, and it is
// never worse than the transfers alone.
//   node scripts/check-strategy.mjs [squads] [weeks]
//   node scripts/check-strategy.mjs locks [squads] [weeks]     transfers and chips fixed to gameweeks, some of them impossible to afford
//   node scripts/check-strategy.mjs exact [squad]     the plan against every timetable of the second set over 3 gameweeks, with and without the Wildcard
import { readFileSync } from "node:fs";
import { loadTs } from "./load-ts.mjs";

const { planStrategy } = await loadTs("src/strategy.ts"), { chipSlots } = await loadTs("src/chips.ts"), { weekValue } = await loadTs("src/sequence.ts");

const LOCKED = process.argv[2] === "locks", [N = "4", WEEKS = "5"] = process.argv.slice(LOCKED ? 3 : 2);
const fc = JSON.parse(readFileSync("public/data/forecast.json", "utf8"));
const gws = Array.from({ length: N === "exact" ? 4 : Number(WEEKS) }, (_, i) => fc.deadline_gw + 1 + i);
const POS = { GKP: 0, DEF: 1, MID: 2, FWD: 3 }, SHAPE = [2, 5, 5, 3];
const players = fc.players.map((p) => ({
  id: p.id, pos: POS[p.pos], team: p.team, price: Math.round(10 * p.price), own: p.own,
  buy: (p.status === "a" || (p.status === "d" && (p.chance_next ?? 0) >= 75)) && p.fixtures.some((f) => gws.includes(f.gw) && f.xi),
  xi: gws.map((g) => p.fixtures.some((f) => f.gw === g && f.xi)),
  ev: gws.map((g) => p.fixtures.filter((f) => f.gw === g).reduce((s, f) => s + (f.full?.xp ?? f.xp), 0)),
}));
const byId = new Map(players.map((p) => [p.id, p])), at = new Map(players.map((p, i) => [p.id, i])), ev = players.map((p) => p.ev);
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
function randomSquad() {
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
let bad = 0;
const fail = (m) => { bad++; console.log("  FAIL", m); };
function check(o, plan) {
  let squad = new Set(o.squad), free = plan.weeks[0].chip === "wc" ? o.freeIfWildcard ?? o.free : o.free, total = 0;
  const legal = (ids, gw) => {
    const ps = ids.map((id) => byId.get(id)), clubs = {};
    ps.forEach((p) => (clubs[p.team] = (clubs[p.team] ?? 0) + 1));
    if (new Set(ids).size !== 15 || SHAPE.some((n, k) => ps.filter((p) => p.pos === k).length !== n)) fail(`GW${gw}: not a legal 15`);
    if (Object.values(clubs).some((n) => n > 3)) fail(`GW${gw}: over 3 from a club`);
    if (ps.reduce((s, p) => s + p.price, 0) > 1000) fail(`GW${gw}: over budget`);
  };
  plan.weeks.forEach((w, i) => {
    w.out.forEach((id) => squad.delete(id) || fail("sells a player not owned")); w.in.forEach((id) => squad.add(id));
    if (w.out.some((id, k) => byId.get(id).pos !== byId.get(w.in[k]).pos)) fail("a move changes position");
    if (squad.size !== 15 || w.squad.some((id) => !squad.has(id))) fail("squad does not follow from the moves");
    legal(w.squad, gws[i]); if (w.freeHit) legal(w.freeHit, gws[i]);
    const kept = w.chip === "wc" || w.chip === "fh", hit = kept ? 0 : 4 * Math.max(0, w.in.length - free);
    if (w.free !== free || w.hit !== hit) fail(`GW${gws[i]}: free ${w.free}/${free}, hit ${w.hit}/${hit}`);
    if (!kept) free = Math.min(5, Math.max(0, free - w.in.length) + 1);
    const sq = (w.freeHit ?? w.squad).map((id) => at.get(id)).sort((a, b) => players[a].pos - players[b].pos);
    total += weekValue(sq, ev, i, o.benchWeight, w.chip) - w.hit;
  });
  total += o.freeValue * free;
  if (Math.abs(total - plan.objective) > 1e-6) fail(`objective ${plan.objective} but the weeks add up to ${total}`);
  const c = plan.weeks.map((w) => w.chip), one = (from, to) => ["wc", "fh", "bb", "tc"].every((k) => c.filter((x, i) => x === k && gws[i] >= from && gws[i] <= to).length <= 1);
  if (!one(1, 19) || !one(20, 38)) fail("a chip played twice in one set");
  if (c.some((x, i) => x === "fh" && c[i + 1] === "fh")) fail("Free Hits back to back");
}
const show = (p) => p.weeks.map((w, i) => `${gws[i]}:${w.in.length}${w.chip ? w.chip.toUpperCase() : ""}`).join(" ");
if (N === "exact") {
  const w3 = [1, 2, 3], P = players.map((p) => ({ ...p, ev: w3.map((k) => p.ev[k]), xi: w3.map((k) => p.xi[k]) })), g3 = w3.map((k) => gws[k]);
  let sq = randomSquad();
  for (let i = 0; i < Number(process.argv[3] ?? 0); i++) sq = randomSquad();
  const slots = chipSlots(g3), o = { players: P, ...sq, gws: g3, lastFh: null, free: 2, hits: true, benchWeight: 0.1, freeValue: 1, hitMade: 0, locks: g3.map(() => []), locked: [], banned: [] };
  const plan = (want) => { let p; try { planStrategy({ ...o, slots: slots.map((slot) => ({ slot, want: want[slot.chip] ?? "save" })) }, (s) => { if (s.plan) { p = s.plan; throw 0; } }); } catch (e) { if (e !== 0) throw e; } return p; };
  for (const have of [["wc", "fh", "bb", "tc"], ["fh", "bb", "tc"]]) {
  const chosen = plan(Object.fromEntries(have.map((c) => [c, "best"])));
  const all = [];
  for (const a of have) for (const b of have) for (const c of have)
    if (a !== b && b !== c && a !== c) all.push([[a, b, c].join(), plan({ [a]: g3[0], [b]: g3[1], [c]: g3[2] }).objective]);
  all.sort((x, y) => y[1] - x[1]);
  console.log(`chosen ${chosen.weeks.map((w) => w.chip)} ${chosen.objective.toFixed(2)}; best of ${all.length}: ${all[0][0]} ${all[0][1].toFixed(2)}; worst ${all.at(-1)[1].toFixed(2)}`);
  }
  process.exit(0);
}
for (let i = 0; LOCKED && i < Number(N); i++) {
  const sq = randomSquad(), own = sq.squad.map((id) => byId.get(id)), used = new Set(sq.squad), locks = gws.map(() => []);
  // one or two ordinary moves, and in every other squad the dearest player in place of the cheapest
  const lock = (w, out, c) => { const p = c.filter((x) => x.pos === out.pos && x.buy && !used.has(x.id))[0]; if (p) { used.add(p.id); locks[w].push({ out: out.id, in: p.id }); } };
  const w1 = Math.floor(rnd() * gws.length), w2 = Math.floor(rnd() * gws.length), byOwn = [...players].sort((a, b) => b.own - a.own);
  lock(w1, own[3 + (i % 4)], byOwn.filter((p) => p.price <= own[3 + (i % 4)].price + 10));
  lock(w2, own[8 + (i % 3)], byOwn.filter((p) => p.price <= own[8 + (i % 3)].price + 15));
  if (i % 2) lock(2, own[14], [...players].sort((a, b) => b.price - a.price));
  const wcGw = gws[i % 3 + 1], free = 1 + (i % 4);
  for (const [label, want] of [["no chips", {}], ["Wildcard fixed", { wc2: wcGw }], ["Free Hit fixed", { fh2: gws[3] }], ["all best", { wc2: "best", fh2: "best", bb2: "best", tc2: "best" }]]) {
    const slots = chipSlots(gws, ["wildcard", "freehit", "bboost", "3xc"].map((name) => ({ name, event: 10 }))).map((slot) => ({ slot, want: slot.used !== null ? "used" : want[slot.key] ?? "save" }));
    const o = { players, ...sq, gws, slots, lastFh: 10, free, hits: i % 3 > 0, benchWeight: 0.1, freeValue: 1, hitMade: 0, locks, locked: [], banned: [] };
    const t = performance.now(), r = planStrategy(o, () => {});
    check(o, r.plan);
    locks.forEach((week, w) => week.forEach((m) => {
      const has = (k, id) => r.plan.weeks[k].squad.includes(id);
      if (r.dropped.includes(w)) return;
      for (let k = 0; k < gws.length; k++) if (has(k, m.in) !== (k >= w) || has(k, m.out) !== (k < w)) return fail(`GW${gws[w]} lock not kept in GW${gws[k]}`);
    }));
    if (r.chipsFit) for (const [key, gw] of Object.entries(want)) if (typeof gw === "number" && r.plan.weeks[gws.indexOf(gw)].chip !== key.slice(0, 2)) fail(`${key} not played in GW${gw}`);
    console.log(i, label.padEnd(15), "locks", locks.map((l) => l.length).join("/"), r.dropped.length ? `dropped GW${r.dropped.map((w) => gws[w])}` : "", r.chipsFit ? "" : "chips do not fit", show(r.plan), r.plan.objective.toFixed(1), `${Math.round(performance.now() - t)} ms`);
  }
}
for (let i = 0; !LOCKED && i < Number(N); i++) {
  const sq = randomSquad();
  for (const [label, want, played] of [["defaults", () => undefined, []], ["all best", () => "best", []],
    ["second set, no WC", () => "best", ["wildcard", "freehit", "bboost", "3xc"].map((name) => ({ name, event: 18 })).concat({ name: "wildcard", event: 20 })]]) {
    const slots = chipSlots(gws, played).map((slot) => ({ slot, want: slot.used !== null ? "used" : want(slot) ?? (slot.to <= gws.at(-1) ? "best" : "save") }));
    const o = { players, ...sq, gws, slots, lastFh: played.some((p) => p.name === "freehit") ? 18 : null, free: 1 + (i % 4), hits: true, benchWeight: 0.1, freeValue: 1, hitMade: 0, locks: gws.map(() => []), locked: [], banned: [] };
    const t = performance.now(), times = [];
    const r = planStrategy(o, (s) => times.push(Math.round(performance.now() - t) + (s.plan ? "*" : "")));
    check(o, r.base); check(o, r.plan);
    if (r.plan.objective < r.base.objective - 1e-6) fail("worse than no chips");
    if (r.plan.weeks.some((w, k) => w.chip && !slots.some((s) => s.slot.chip === w.chip && s.want !== "used" && gws[k] >= s.slot.from && gws[k] <= s.slot.to))) fail("plays a chip that is gone");
    console.log(i, label.padEnd(18), `${r.base.objective.toFixed(1)} -> ${r.plan.objective.toFixed(1)}`, show(r.plan), `ms ${times.join(" ")}`);
    if (i === 0 && label === "all best") for (const [c, g] of Object.entries(r.gains)) console.log("   ", c, g.map((x) => x?.toFixed(1)).join(" "));
  }
}
console.log(bad ? `${bad} failures` : "all legal, all sums agree");
process.exit(bad ? 1 : 0);
