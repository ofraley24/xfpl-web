// Build-time text from this week's data for the static (pre-JavaScript) summary of each page, so search engines and AI
// crawlers that don't run JavaScript see the actual numbers: the top projected players, goal chances, fixtures, the
// predicted table and the track record. Used only by vite.config.ts (pages()); React replaces it on load.
// Pure: the caller reads public/data/*.json and passes the parsed objects (null when a file is missing).
import { CHIP_GUIDE, CHIP_RULES } from "./chipGuide";
import { suggestions } from "./compareIdeas";
import type { RouteKey } from "./routes";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface SummaryData { forecast: any | null; track: any | null; table: any | null }

const esc = (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const pct = (v: number) => (v < 0.005 ? "<1%" : `${Math.round(v * 100)}%`);
const f1 = (v: number) => v.toFixed(1);
const list = (items: string[], ordered = true) => (ordered ? `<ol>${items.map((i) => `<li>${i}</li>`).join("")}</ol>` : `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`);
const ukTime = (iso: string, withTime = true) => new Date(iso.replace(/T(\d\d:\d\d)Z$/, "T$1:00Z")).toLocaleString("en-GB", {
  weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London",
  ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
});

interface Row { name: string; team: string; pos: string; price: number; own: number; xp: number; p10: number; pg: number; pa: number; opp: string; starter: boolean }

// One row per player with a fixture in gameweek gw: unconditional xP (start, sub or not play), P(10+), P(goal), P(assist).
function gwRows(fc: any, gw: number): Row[] {
  const team = new Map<number, string>(fc.teams.map((t: any) => [t.id, t.short]));
  const rows: Row[] = [];
  for (const pl of fc.players) {
    const fx = pl.fixtures.filter((f: any) => f.gw === gw);
    if (!fx.length) continue;
    // Gameweek distribution: convolve the fixtures' pmfs (double gameweeks).
    let lo = 0, p = [1];
    for (const f of fx) {
      const m = (f.full ?? f).pmf;
      const q = new Array(p.length + m.p.length - 1).fill(0);
      p.forEach((a: number, i: number) => m.p.forEach((b: number, j: number) => { q[i + j] += a * b; }));
      lo += m.lo; p = q;
    }
    const p10 = p.reduce((s, v, i) => s + (lo + i >= 10 ? v : 0), 0);
    const any = (k: string) => 1 - fx.reduce((s: number, f: any) =>
      s * (1 - ((f.p_start ?? 0) * (f.probs?.[k] ?? 0) + (f.p_sub ?? 0) * (f.probs_sub?.[k] ?? 0))), 1);
    rows.push({
      name: pl.name, team: team.get(pl.team) ?? "", pos: pl.pos, price: pl.price, own: pl.own,
      xp: fx.reduce((s: number, f: any) => s + (f.full?.xp ?? f.xp), 0), p10, pg: any("g"), pa: any("a"),
      starter: fx.some((f: any) => f.xi) && (pl.status === "a" || (pl.status === "d" && (pl.chance_next ?? 0) >= 75)),   // as fit() in squad.ts
      opp: fx.map((f: any) => `${team.get(f.opp)} (${f.home ? "H" : "A"})`).join(" and "),
    });
  }
  return rows;
}

const who = (r: Row) => `${esc(r.name)} (${esc(r.team)}, ${esc(r.pos)}, £${f1(r.price)}m, v ${esc(r.opp)})`;

function header(fc: any): string {
  const made = ukTime(fc.generated_utc, false);
  return `<p>Latest forecast: gameweek ${fc.deadline_gw} of the ${esc(fc.season)} season, deadline ${esc(ukTime(fc.deadline_utc))} UK time, updated ${esc(made)}.</p>`;
}

function trackSentence(tr: any): string {
  const o = tr?.overall;
  const scored = (tr?.gameweeks ?? []).filter((g: any) => g.model && g.fpl_same);
  if (!o?.model || !o?.fpl_same || !scored.length) return "";
  const wins = scored.filter((g: any) => g.model.mae < g.fpl_same.mae).length;
  return `<p>Track record (${esc(tr.season)}, ${o.gws} gameweeks, players who started): mean absolute error ${o.model.mae.toFixed(2)} points against ${o.fpl_same.mae.toFixed(2)} for FPL's own expected points, lower in ${wins} of ${scored.length} gameweeks.</p>`;
}

export function liveSummary(key: RouteKey, d: SummaryData): string {
  const fc = d.forecast;
  const gw: number | undefined = fc?.deadline_gw;
  const rows = fc && gw != null ? gwRows(fc, gw).sort((a, b) => b.xp - a.xp) : [];
  const out: string[] = [];

  if (key === "overview" && rows.length) {
    const top = rows.slice(0, 10);
    const diffs = rows.filter((r) => r.own < 10 && !top.slice(0, 5).includes(r)).slice(0, 5);
    out.push(`<h2>FPL gameweek ${gw} expected points</h2>`, header(fc),
      `<p>Highest expected FPL points for gameweek ${gw}: ${top.slice(0, 3).map((r) => `${esc(r.name)} ${f1(r.xp)}`).join(", ")}.</p>`,
      list(top.map((r) => `${who(r)}: ${f1(r.xp)} expected points, ${pct(r.p10)} chance of 10 or more`)),
      `<h3>Differentials (under 10% owned)</h3>`,
      list(diffs.map((r) => `${who(r)}: ${f1(r.xp)} expected points, ${f1(r.own)}% owned`)),
      trackSentence(d.track));
  }

  if (key === "planner" && rows.length) {
    out.push(`<h2>Top FPL points predictions for gameweek ${gw}</h2>`, header(fc));
    for (const [pos, label] of [["GKP", "Goalkeepers"], ["DEF", "Defenders"], ["MID", "Midfielders"], ["FWD", "Forwards"]]) {
      out.push(`<h3>${label}</h3>`, list(rows.filter((r) => r.pos === pos).slice(0, 5).map((r) => `${who(r)}: ${f1(r.xp)} xP`)));
    }
    // Over the next six gameweeks (blank gameweeks count as zero).
    const horizon: number[] = fc.gameweeks.slice(0, 6);
    const team = new Map<number, string>(fc.teams.map((t: any) => [t.id, t.short]));
    const multi = fc.players.map((pl: any) => ({
      pl, xp: pl.fixtures.filter((f: any) => horizon.includes(f.gw)).reduce((s: number, f: any) => s + (f.full?.xp ?? f.xp), 0),
    })).sort((a: any, b: any) => b.xp - a.xp).slice(0, 10);
    out.push(`<h3>Most expected points, gameweeks ${horizon[0]}–${horizon[horizon.length - 1]}</h3>`,
      list(multi.map((m: any) => `${esc(m.pl.name)} (${esc(team.get(m.pl.team))}, ${esc(m.pl.pos)}, £${f1(m.pl.price)}m): ${f1(m.xp)} xP`)));
  }

  if (key === "squad" && rows.length) {
    out.push(`<h2>Best Triple Captain picks by gameweek</h2>`, header(fc),
      `<p>The expected points a Triple Captain adds: the best pick in each gameweek, and the next best.</p>`,
      list((fc.gameweeks as number[]).map((g) => ({ g, top: gwRows(fc, g).filter((r) => r.starter).sort((a, b) => b.xp - a.xp).slice(0, 2) })).filter((x) => x.top.length)
        .map((x) => `Gameweek ${x.g}: ${x.top.map((r) => `${esc(r.name)} v ${esc(r.opp)}, ${f1(r.xp)}`).join("; ")}`), false),
      `<h2>When to use each chip</h2>`, `<p>${esc(CHIP_RULES)}</p>`,
      ...CHIP_GUIDE.map((c) => `<h3>${esc(c.name)}</h3><p>${esc(c.text)}</p>`));
  }

  if (key === "compare" && rows.length) {
    // the comparisons the page suggests: at each position, the two highest projections at about the same price
    const horizon: number[] = fc.gameweeks.slice(0, 6), a = horizon[0], z = horizon[horizon.length - 1];
    const xp = (pl: any) => pl.fixtures.filter((f: any) => f.gw >= a && f.gw <= z).reduce((s: number, f: any) => s + (f.full?.xp ?? f.xp), 0);
    const say = (pl: any) => `${esc(pl.name)} (£${f1(pl.price)}m) ${f1(xp(pl))}`;
    const next = new Map(rows.map((r) => [r.name + r.pos, r]));
    out.push(`<h2>FPL comparisons for gameweeks ${a}–${z}</h2>`, header(fc),
      list(suggestions(fc.players, a, z, xp).map(([p, q]) => {
        const g = [p, q].map((x) => next.get(x.name + x.pos)).filter((r) => r) as Row[];
        return `${esc(p.name)} v ${esc(q.name)}: ${say(p)}, ${say(q)} expected points${g.length === 2 ? `; chance of 10 or more in gameweek ${gw}: ${pct(g[0].p10)} and ${pct(g[1].p10)}` : ""}`;
      }), false));
  }

  if (key === "events" && rows.length) {
    const byG = [...rows].sort((a, b) => b.pg - a.pg).slice(0, 10);
    const byA = [...rows].sort((a, b) => b.pa - a.pa).slice(0, 10);
    out.push(`<h2>FPL gameweek ${gw} goal and assist chances</h2>`, header(fc),
      `<p>Most likely to score in gameweek ${gw}: ${byG.slice(0, 3).map((r) => `${esc(r.name)} ${pct(r.pg)}`).join(", ")}.</p>`,
      `<h3>Anytime goalscorer</h3>`, list(byG.map((r) => `${who(r)}: ${pct(r.pg)}`)),
      `<h3>Anytime assist</h3>`, list(byA.map((r) => `${who(r)}: ${pct(r.pa)}`)));
  }

  if (key === "fixtures" && fc && gw != null) {
    const team = new Map<number, string>(fc.teams.map((t: any) => [t.id, t.name]));
    const fx = fc.fixtures.filter((f: any) => f.gw === gw);
    if (fx.length) {
      const cs = fx.flatMap((f: any) => [{ t: f.home, cs: f.cs_home, opp: f.away, h: "H" }, { t: f.away, cs: f.cs_away, opp: f.home, h: "A" }])
        .sort((a: any, b: any) => b.cs - a.cs).slice(0, 5);
      out.push(`<h2>Gameweek ${gw} fixtures: expected goals and clean sheets</h2>`, header(fc),
        `<p>Best clean-sheet chances in gameweek ${gw}: ${cs.map((c: any) => `${esc(team.get(c.t))} ${pct(c.cs)} (v ${esc(team.get(c.opp))}, ${c.h})`).join(", ")}.</p>`,
        list(fx.map((f: any) => `${esc(team.get(f.home))} ${f.xg_home.toFixed(2)} – ${f.xg_away.toFixed(2)} ${esc(team.get(f.away))} (expected goals; clean sheet ${pct(f.cs_home)} / ${pct(f.cs_away)})`), false));
    }
  }

  if (key === "table" && d.table?.teams?.length) {
    const t = d.table;
    const teams = [...t.teams].sort((a: any, b: any) => b.exp_pts - a.exp_pts);
    const releg = [...t.teams].sort((a: any, b: any) => b.p_releg - a.p_releg).slice(0, 3);
    out.push(`<h2>Predicted ${esc(t.season)} Premier League table</h2>`,
      `<p>From ${(t.meta?.n_sims ?? 10000).toLocaleString("en-GB")} simulations of the remaining fixtures, after ${t.meta?.matches_played ?? "?"} matches (updated ${esc(ukTime(t.generated_utc, false))}). Title favourites: ${teams.slice(0, 3).map((x: any) => `${esc(x.name)} ${pct(x.p_title)}`).join(", ")}. Most likely relegated: ${releg.map((x: any) => `${esc(x.name)} ${pct(x.p_releg)}`).join(", ")}.</p>`,
      list(teams.map((x: any) => `${esc(x.name)}: ${f1(x.exp_pts)} expected points (80% range ${x.p10}–${x.p90}); title ${pct(x.p_title)}, top four ${pct(x.p_top4)}, relegation ${pct(x.p_releg)}`)));
  }

  if (key === "record" && d.track) {
    const s = trackSentence(d.track);
    const gws = (d.track.gameweeks ?? []).filter((g: any) => g.model && g.fpl_same);
    if (s) out.push(`<h2>${esc(d.track.season)} results so far</h2>`, s,
      list(gws.map((g: any) => `Gameweek ${g.gw} (${g.n} starters): model error ${g.model.mae.toFixed(2)}, FPL ${g.fpl_same.mae.toFixed(2)}`), false));
  }

  return out.join("\n        ");
}
