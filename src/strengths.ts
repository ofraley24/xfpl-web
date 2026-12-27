// Helpers for the interactive steps on the "How it works" page.
import type { Fixture } from "./types";

/** Poisson draw from one uniform number: with the same number, a higher rate never gives fewer. */
export function poisson(rate: number, u: number) {
  let k = 0, p = Math.exp(-rate), c = p;
  while (u > c && k < 25) { k++; p *= rate / k; c += p; }
  return k;
}

/** Every team's attack and defence, as goals relative to an average side, read off the published expected goals:
 *  log(expected goals) = level + home + attack - defence. */
export interface Strengths { level: number; home: number; att: Map<number, number>; def: Map<number, number> }
export function strengths(fixtures: Fixture[]): Strengths {
  const att = new Map<number, number>(), def = new Map<number, number>();
  const rows = fixtures.flatMap((f) => [{ a: f.home, d: f.away, h: 1, y: Math.log(f.xg_home) }, { a: f.away, d: f.home, h: 0, y: Math.log(f.xg_away) }]);
  rows.forEach((r) => { att.set(r.a, 0); def.set(r.d, 0); });
  let level = 0, home = 0;
  const avg = (rs: typeof rows, v: (r: (typeof rows)[0]) => number) => rs.reduce((s, r) => s + v(r), 0) / Math.max(1, rs.length);
  const fit = (r: (typeof rows)[0]) => level + home * r.h + att.get(r.a)! - def.get(r.d)!;
  const by = (k: "a" | "d") => { const m = new Map<number, typeof rows>(); rows.forEach((r) => m.set(r[k], [...(m.get(r[k]) ?? []), r])); return m; };
  const A = by("a"), D = by("d"), H = rows.filter((r) => r.h), N = rows.filter((r) => !r.h);
  for (let it = 0; it < 400; it++) {
    level += avg(N, (r) => r.y - fit(r));
    home += avg(H, (r) => r.y - fit(r));
    A.forEach((rs, t) => att.set(t, att.get(t)! + avg(rs, (r) => r.y - fit(r))));
    D.forEach((rs, t) => def.set(t, def.get(t)! - avg(rs, (r) => r.y - fit(r))));
  }
  for (const [m, sign] of [[att, 1], [def, -1]] as const) {
    const c = [...m.values()].reduce((s, x) => s + x, 0) / m.size;
    m.forEach((x, t) => m.set(t, x - c));
    level += sign * c;
  }
  return { level, home, att, def };
}
