// Points distributions: each player-fixture carries its simulated probability mass function (pmf).
import { fixtureKey } from "./data";
import type { Player, Pmf } from "./types";

export const mean = (d: Pmf) => d.p.reduce((s, p, i) => s + p * (d.lo + i), 0);

/** Distribution of a sum of independent scores (convolution). */
export function convolve(a: Pmf, b: Pmf): Pmf {
  const p = new Array(a.p.length + b.p.length - 1).fill(0);
  for (let i = 0; i < a.p.length; i++) {
    if (!a.p[i]) continue;
    for (let j = 0; j < b.p.length; j++) p[i + j] += a.p[i] * b.p[j];
  }
  return { lo: a.lo + b.lo, p };
}

export const scale = (d: Pmf, k: number): Pmf => {
  // k x score (captain = 2, triple captain = 3): values lo*k, (lo+1)*k, ...
  const p = new Array((d.p.length - 1) * k + 1).fill(0);
  d.p.forEach((q, i) => (p[i * k] += q));
  return { lo: d.lo * k, p };
};

export const ZERO: Pmf = { lo: 0, p: [1] };

export const sumAll = (ds: Pmf[]) => ds.reduce(convolve, ZERO);

/** P(score >= x) */
export const atLeast = (d: Pmf, x: number) =>
  d.p.reduce((s, p, i) => (d.lo + i >= x ? s + p : s), 0);

export function quantile(d: Pmf, q: number) {
  let c = 0;
  for (let i = 0; i < d.p.length; i++) {
    c += d.p[i];
    if (c >= q - 1e-12) return d.lo + i;
  }
  return d.lo + d.p.length - 1;
}

/** P(a > b) + 0.5 P(a = b) for independent a, b */
export function beats(a: Pmf, b: Pmf) {
  const cb: number[] = [];
  let c = 0;
  for (const p of b.p) cb.push((c += p));
  const cdfB = (x: number) => {
    const i = x - b.lo;
    if (i < 0) return 0;
    if (i >= cb.length) return 1;
    return cb[i];
  };
  let win = 0;
  a.p.forEach((p, i) => {
    const x = a.lo + i;
    const below = cdfB(x - 1);
    const eq = cdfB(x) - below;
    win += p * (below + 0.5 * eq);
  });
  return win;
}

/** One random score from a pmf. */
export function sample(d: Pmf, u = Math.random()) {
  let c = 0;
  for (let i = 0; i < d.p.length; i++) {
    c += d.p[i];
    if (u <= c) return d.lo + i;
  }
  return d.lo + d.p.length - 1;
}

/** A player's points distribution for one gameweek (doubles convolved), or null if no fixture / no distribution. */
export function gwPmf(p: Player, gw: number, excluded: Set<string>): Pmf | null {
  const fx = p.fixtures.filter((f) => f.gw === gw && !excluded.has(fixtureKey(p.id, f.fixture)));
  if (!fx.length || fx.some((f) => !f.pmf)) return null;
  return sumAll(fx.map((f) => f.pmf!));
}

/** Each score's chance of being the highest of the group, for independent scores. A tie at the top is shared equally, so they add up to 1. */
export function topChances(ds: Pmf[]): number[] {
  const at = (d: Pmf, x: number) => d.p[x - d.lo] ?? 0;
  const lo = Math.min(...ds.map((d) => d.lo)), hi = Math.max(...ds.map((d) => d.lo + d.p.length - 1));
  const below = ds.map(() => 0), out = ds.map(() => 0);
  for (let x = lo; x <= hi; x++) {
    ds.forEach((d, i) => {
      // ties[k]: k of the others are level on x and the rest are below it
      let ties = [1];
      ds.forEach((o, j) => {
        if (j === i) return;
        const next = new Array(ties.length + 1).fill(0);
        ties.forEach((t, k) => { next[k] += t * below[j]; next[k + 1] += t * at(o, x); });
        ties = next;
      });
      out[i] += at(d, x) * ties.reduce((s, t, k) => s + t / (k + 1), 0);
    });
    ds.forEach((d, i) => { below[i] += at(d, x); });
  }
  return out;
}
