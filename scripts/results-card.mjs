// Results cards for X/Bluesky (1200 px wide, rendered at 2x), in the site's print design, for the matches finished on one
// day. Minimal text by design: title, key, axes, URL. The explanation goes in the post.
//   ratings  per team: model's pre-match xG, chances created (FPL/Opta xG), goals; and roughly how far its pi attack rating
//            moves (update rule and fitted parameters from ../xFPL/model_v1/fitted_params_v1.json; FPL xG includes
//            penalties while the model uses non-penalty xG, so approximate)
//   finish   per team: goals against chances created, with the goals = xG line
//   scorecard the Overview's model check: goals v expected, points v xP, with the points-v-xP chart
//   players  the day's top scorers: the model's full points distribution with the actual score marked, and the
//            pre-deadline chance of scoring that many or more
// Usage (in xfpl-web): node scripts/results-card.mjs 2026-12-19 [--highlight NEW,LEE] [--players 6]
//   [--title-ratings ".."] [--title-finish ".."] [--title-players ".."]
// Writes public/share/results-<date>-<card>.png (git-ignored).
import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";

const die = (m) => { console.error(`results-card: ${m}`); process.exit(1); };
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const day = process.argv[2] ?? die("give a date, e.g. 2026-12-19");
const fc = JSON.parse(readFileSync(resolve("public/data/forecast.json"), "utf8"));
const P = JSON.parse(readFileSync(resolve("../xFPL/model_v1/fitted_params_v1.json"), "utf8"));
const browser = [process.env.XFPL_BROWSER, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find((p) => p && existsSync(p)) ?? die("no Chrome or Edge");

// --- the numbers ---------------------------------------------------------------------------------------------------
const get = async (u) => (await fetch(`https://fantasy.premierleague.com/api/${u}`)).json();
const fpl = (await get(`fixtures/?event=${fc.deadline_gw}`)).filter((f) => f.kickoff_time.startsWith(day) && f.finished_provisional);
if (!fpl.length) die(`no finished fixtures on ${day}`);
const live = new Map((await get(`event/${fc.deadline_gw}/live/`)).elements.map((e) => [e.id, e.stats]));
const teamOf = new Map(fc.players.map((p) => [p.id, p.team]));
const fixOf = (t) => fpl.find((f) => f.team_h === t || f.team_a === t);
// (fixture, team) -> xG summed over its players. stats are gameweek-wide: fine without a double gameweek.
const xgFor = new Map();
for (const [id, s] of live) {
  const t = teamOf.get(id), f = fixOf(t);
  if (f && s.minutes) xgFor.set(`${f.id}:${t}`, (xgFor.get(`${f.id}:${t}`) ?? 0) + Number(s.expected_goals || 0));
}
const short = new Map(fc.teams.map((t) => [t.id, t.short]));
const name = new Map(fc.teams.map((t) => [t.id, t.name]));
const psi = (e) => Math.sign(e) * 3 * Math.log10(1 + Math.abs(e));
const teams = [];
for (const f of fpl) {
  const m = fc.fixtures.find((x) => x.id === f.id) ?? die(`fixture ${f.id} not in forecast`);
  for (const [t, o, lam, g, og, home] of [[f.team_h, f.team_a, m.xg_home, f.team_h_score, f.team_a_score, true],
                                         [f.team_a, f.team_h, m.xg_away, f.team_a_score, f.team_h_score, false]]) {
    const xg = xgFor.get(`${f.id}:${t}`) ?? 0;
    const e = P.alpha * xg + (1 - P.alpha) * g - lam;
    teams.push({ t, o, home, lam, xg, g, og, move: Math.exp(P.lr_attack * psi(e) / P.scale) - 1 });
  }
}
teams.sort((a, b) => b.move - a.move);
for (const r of teams) console.log(`${short.get(r.t)} ${r.g}-${r.og} ${short.get(r.o)}  pre ${r.lam.toFixed(2)}  xG ${r.xg.toFixed(2)}  attack ${(r.move * 100).toFixed(1)}%`);

const scorers = fc.players.map((p) => {
  const f = p.fixtures.find((x) => x.gw === fc.deadline_gw), s = live.get(p.id);
  if (!f || !s?.minutes || !fpl.some((x) => x.id === f.fixture)) return null;
  const pmf = (f.full ?? f).pmf, pts = s.total_points;
  const atLeast = pmf.p.reduce((a, v, i) => a + (pmf.lo + i >= pts ? v : 0), 0);
  return { name: p.name, team: p.team, pos: p.pos, pts, pmf, atLeast, xp: (f.full ?? f).xp };
}).filter(Boolean).sort((a, b) => b.pts - a.pts || a.atLeast - b.atLeast).slice(0, Number(arg("--players") ?? 6));
for (const r of scorers) console.log(`${r.name} ${r.pts} pts  xP ${r.xp.toFixed(2)}  P(>=) ${(r.atLeast * 100).toFixed(1)}%`);

// --- shared look ---------------------------------------------------------------------------------------------------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const font = (p) => pathToFileURL(resolve("node_modules/@fontsource-variable", p)).href;
const BG = "#f4f0e6", INK = "#1c1915", MUTE = "#5a5246", FAINT = "#877d6d", RULE = "#d8d0bd", BAND = "#ece5d6",
  ACCENT = "#b3361c", BLUE = "#2a5f8f", PMF = ["#c3b9a5", "#7d93a6", "#b3361c"];
const hi = new Set((arg("--highlight") ?? "").split(",").filter(Boolean));
const when = new Date(`${day}T12:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const STYLE = `<style>
@font-face { font-family: "Newsreader"; src: url("${font("newsreader/files/newsreader-latin-opsz-normal.woff2")}") format("woff2"); font-weight: 200 800; }
@font-face { font-family: "Newsreader"; src: url("${font("newsreader/files/newsreader-latin-opsz-italic.woff2")}") format("woff2"); font-weight: 200 800; font-style: italic; }
@font-face { font-family: "Libre Franklin"; src: url("${font("libre-franklin/files/libre-franklin-latin-wght-normal.woff2")}") format("woff2"); font-weight: 100 900; }
html, body { margin: 0; width: 1200px; }
body { background: ${BG}; color: ${INK}; font-family: "Libre Franklin", sans-serif; box-sizing: border-box; padding: 40px 56px 30px; }
.mast { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px double ${INK}; padding-bottom: 12px; }
.word { font-family: "Newsreader", serif; font-size: 34px; font-weight: 600; letter-spacing: -.02em; font-variation-settings: "opsz" 72; line-height: 1; }
.word i { color: ${ACCENT}; font-weight: 500; }
.kicker { display: inline-block; margin-top: 24px; border-top: 1px solid ${INK}; padding-top: 7px; text-transform: uppercase;
  letter-spacing: .09em; font-size: 14px; font-weight: 650; color: ${ACCENT}; }
h1 { font-family: "Newsreader", serif; font-weight: 500; font-size: 56px; line-height: 1.04; margin: 10px 0 22px; letter-spacing: -.01em; font-variation-settings: "opsz" 72; }
.key { display: flex; gap: 26px; font-size: 15px; color: ${MUTE}; margin-bottom: 8px; align-items: center; }
.key span { display: inline-flex; align-items: center; gap: 7px; }
.key i { display: inline-block; width: 14px; height: 14px; border-radius: 50%; }
table { width: 100%; border-collapse: collapse; border-bottom: 1px solid ${INK}; }
th { font-size: 12px; color: ${MUTE}; font-weight: 600; text-transform: uppercase; letter-spacing: .07em; text-align: left; padding: 0 0 6px; vertical-align: bottom; box-shadow: inset 0 -1px 0 ${INK}; }
th.r { text-align: right; padding-right: 8px; }
.axis { position: relative; height: 16px; margin-top: 4px; text-transform: none; letter-spacing: 0; }
.axis span { position: absolute; transform: translateX(-50%); font-size: 12px; color: ${FAINT}; font-weight: 500; }
td { padding: 2px 0; border-top: 1px solid ${RULE}; vertical-align: middle; line-height: 0; }
tr:first-child td { border-top: 0; }
tr.hl td { background: ${BAND}; }
td.n { font-weight: 650; font-size: 19px; line-height: 1.15; padding-left: 8px; width: 210px; }
td.n div { font-weight: 400; color: ${MUTE}; font-size: 14px; }
td.v { font-family: "Newsreader", serif; font-weight: 600; font-size: 26px; text-align: right; padding-right: 8px; line-height: 1; font-variant-numeric: tabular-nums; }
td.v.a { color: ${ACCENT}; }
th.mh, td.m { padding-left: 40px; }
.foot { display: flex; justify-content: flex-end; margin-top: 14px; }
.url { font-family: "Newsreader", serif; font-size: 30px; font-weight: 600; white-space: nowrap; font-variation-settings: "opsz" 72; }
.url i { color: ${ACCENT}; font-style: normal; }
</style>`;
const page = (kicker, title, body) => `<!doctype html><html lang="en"><head><meta charset="UTF-8" />${STYLE}</head><body>
<div class="mast"><div class="word">Quantitative <i>FPL</i></div></div>
<div class="kicker">${esc(kicker)}</div><h1>${esc(title)}</h1>${body}
<div class="foot"><span class="url">quantfpl<i>.com</i></span></div>
<script>document.fonts.ready.then(() => { document.body.dataset.h = Math.ceil(document.body.getBoundingClientRect().height); });</script></body></html>`;
const dot = (c) => `<span><i style="${c}"></i>`;
const KEY_RING = `box-shadow: inset 0 0 0 2.5px ${INK}`;

// --- card: ratings -------------------------------------------------------------------------------------------------
function ratingsCard() {
  const GMAX = Math.max(4, Math.ceil(Math.max(...teams.flatMap((r) => [r.g, r.xg, r.lam]))));
  const W1 = 520, RH = 50, MMAX = Math.max(0.06, ...teams.map((r) => Math.abs(r.move))) * 1.05, W2 = 300;
  const gx = (v) => 14 + (v / GMAX) * (W1 - 28), mx = (v) => W2 / 2 + (v / MMAX) * (W2 / 2 - 4);
  const pctS = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)}%`;
  const dots = (r) => {
    const lo = Math.min(r.lam, r.xg, r.g), hi_ = Math.max(r.lam, r.xg, r.g), y = RH / 2;
    return `<svg width="${W1}" height="${RH}">
      ${[...Array(GMAX + 1).keys()].map((v) => `<line x1="${gx(v)}" x2="${gx(v)}" y1="0" y2="${RH}" stroke="${RULE}"/>`).join("")}
      <line x1="${gx(lo)}" x2="${gx(hi_)}" y1="${y}" y2="${y}" stroke="${FAINT}" stroke-width="2"/>
      <circle cx="${gx(r.lam)}" cy="${y}" r="8" fill="${BG}" stroke="${INK}" stroke-width="2.5"/>
      <circle cx="${gx(r.xg)}" cy="${y}" r="8" fill="${BLUE}" stroke="${BG}" stroke-width="2"/>
      <circle cx="${gx(r.g)}" cy="${y}" r="8" fill="${ACCENT}" stroke="${BG}" stroke-width="2"/></svg>`;
  };
  const bar = (r) => {
    const x0 = mx(0), x1 = mx(r.move), y = RH / 2;
    return `<svg width="${W2}" height="${RH}"><line x1="${x0}" x2="${x0}" y1="0" y2="${RH}" stroke="${INK}"/>
      <rect x="${Math.min(x0, x1)}" y="${y - 9}" width="${Math.abs(x1 - x0)}" height="18" fill="${r.move >= 0 ? INK : FAINT}" rx="2"/></svg>`;
  };
  const row = (r) => `<tr class="${hi.has(short.get(r.t)) ? "hl" : ""}">
    <td class="n">${esc(name.get(r.t))}<div>${r.home ? "v" : "at"} ${esc(short.get(r.o))} · ${r.g}–${r.og}</div></td>
    <td>${dots(r)}</td><td class="m">${bar(r)}</td><td class="v">${pctS(r.move)}</td></tr>`;
  const axis = `<div class="axis" style="width:${W1}px">${[...Array(GMAX + 1).keys()].map((v) => `<span style="left:${gx(v)}px">${v}</span>`).join("")}</div>`;
  return page(`Team ratings · ${when}`, arg("--title-ratings") ?? "Attack rating change after each match",
    `<div class="key">${dot(KEY_RING)}Forecast</span>${dot(`background:${BLUE}`)}xG</span>${dot(`background:${ACCENT}`)}Goals</span></div>
     <table><tr><th></th><th>${axis}</th><th colspan="2" class="mh">Attack rating</th></tr>${teams.map(row).join("")}</table>`);
}

// --- card: finishing (goals v xG) ----------------------------------------------------------------------------------
function finishCard() {
  const W = 1088, H = 660, L = 56, B = 48, T = 40, R = 24;
  const MAX = Math.max(4, Math.ceil(Math.max(...teams.flatMap((r) => [r.g, r.xg]))));
  const x = (v) => L + (v / MAX) * (W - L - R), y = (v) => H - B - (v / MAX) * (H - B - T);
  const grid = [...Array(MAX + 1).keys()].map((v) => `<line x1="${x(v)}" x2="${x(v)}" y1="${T}" y2="${H - B}" stroke="${RULE}"/>
    <line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${RULE}"/>
    <text x="${x(v)}" y="${H - B + 24}" text-anchor="middle" class="t">${v}</text>
    <text x="${L - 14}" y="${y(v) + 5}" text-anchor="end" class="t">${v}</text>`).join("");
  // label right of the dot, or above it when another dot on the same row sits where the label would go
  const label = (r, h) => {
    const cx = x(r.xg), cy = y(r.g), cls = `lb${h ? " h" : ""}`, txt = esc(short.get(r.t));
    const blocked = teams.some((o) => o !== r && o.g === r.g && x(o.xg) > cx && x(o.xg) - cx < 80);
    return blocked ? `<text x="${cx}" y="${cy - 18}" text-anchor="middle" class="${cls}">${txt}</text>`
      : `<text x="${cx + 16}" y="${cy + 6}" class="${cls}">${txt}</text>`;
  };
  const pts = teams.map((r) => {
    const h = hi.has(short.get(r.t));
    return `<circle cx="${x(r.xg)}" cy="${y(r.g)}" r="${h ? 11 : 9}" fill="${h ? ACCENT : BLUE}" stroke="${BG}" stroke-width="2.5"/>
      ${label(r, h)}`;
  }).join("");
  // greedy label placement: try right, left, above, below each named dot; skip a spot that overlaps a placed label
  const labels = () => {
    const placed = [], out = [];
    for (const r of rows.filter((x) => named.includes(x.id)).sort((a, b) => b.pts - a.pts)) {
      const cx = sx(r.xp), cy = sy(r.pts), w = r.name.length * 9.6, h = 20;
      const spots = [[cx + 12, cy - 10, "start"], [cx - 12 - w, cy - 10, "end"], [cx - w / 2, cy - 34, "middle"], [cx - w / 2, cy + 14, "middle"]];
      const fits = ([x0, y0]) => x0 >= L && x0 + w <= W - R && !placed.some((b) => x0 < b[0] + b[2] && b[0] < x0 + w && y0 < b[1] + b[3] && b[1] < y0 + h);
      const sp = spots.find(fits) ?? spots[0];
      placed.push([sp[0], sp[1], w, h]);
      const tx = sp[2] === "start" ? sp[0] : sp[2] === "end" ? sp[0] + w : sp[0] + w / 2;
      out.push(`<circle cx="${cx}" cy="${sy(r.pts + jit(r.id) * 0.6)}" r="6" fill="${BLUE}" stroke="${BG}" stroke-width="1.5"/>
        <text x="${tx}" y="${sp[1] + 15}" text-anchor="${sp[2]}" class="lb">${esc(r.name)}</text>`);
    }
    return out.join("");
  };
  const svg = `<svg width="${W}" height="${H}" style="display:block">
    <style>.t{font:500 14px 'Libre Franklin';fill:${FAINT}} .ax{font:600 13px 'Libre Franklin';fill:${MUTE};letter-spacing:.07em}
      .lb{font:650 17px 'Libre Franklin';fill:${MUTE}} .lb.h{fill:${INK};font-size:19px}</style>
    ${grid}<line x1="${x(0)}" y1="${y(0)}" x2="${x(MAX)}" y2="${y(MAX)}" stroke="${INK}" stroke-width="1.5" stroke-dasharray="6 6"/>
    <text x="${x(MAX * 0.65) + 14}" y="${y(MAX * 0.65) + 30}" class="t">goals = xG</text>
    ${pts}
    <text x="${W - R}" y="${H - 4}" text-anchor="end" class="ax">XG</text>
    <text x="${L - 14}" y="${T - 22}" class="ax">GOALS</text></svg>`;
  return page(`Finishing · ${when}`, arg("--title-finish") ?? "Goals scored v xG created", svg);
}

// --- card: players (distribution with the actual score) ------------------------------------------------------------
function playersCard() {
  const LO = -2, HI = 20, BW = 24, BH = 64;
  const ymax = Math.max(...scorers.map((r) => Math.max(...r.pmf.p)));
  const spark = (r) => {
    const bins = new Array(HI - LO + 1).fill(0);
    r.pmf.p.forEach((v, i) => { bins[Math.min(HI, Math.max(LO, r.pmf.lo + i)) - LO] += v; });
    const a = Math.min(HI, r.pts) - LO;
    const bars = bins.map((v, i) => {
      const h = Math.max(v > 0.0005 ? 1.5 : 0, (v / ymax) * BH);
      return `<rect x="${i * BW}" y="${BH - h + 8}" width="${BW - 3}" height="${h}" fill="${PMF[LO + i >= 10 ? 2 : LO + i >= 5 ? 1 : 0]}" opacity="${i === a ? 1 : .55}"/>`;
    }).join("");
    const cx = a * BW + (BW - 3) / 2;
    return `<svg width="${bins.length * BW}" height="${BH + 10}"><line x1="0" x2="${bins.length * BW}" y1="${BH + 8.5}" y2="${BH + 8.5}" stroke="${RULE}"/>${bars}
      <line x1="${cx}" x2="${cx}" y1="0" y2="${BH + 10}" stroke="${INK}" stroke-width="2.5"/><circle cx="${cx}" cy="4" r="4" fill="${INK}"/></svg>`;
  };
  const odds = (p) => (p >= 0.5 ? `${Math.round(p * 100)}%` : `1 in ${Math.round(1 / p)}`);
  const axis = `<div class="axis">${[0, 5, 10, 15, 20].map((v) => `<span style="left:${(v - LO) * BW + (BW - 3) / 2}px">${v === 20 ? "20+" : v}</span>`).join("")}</div>`;
  const row = (r) => `<tr><td class="n">${esc(r.name)}<div>${esc(short.get(r.team))} · ${esc(r.pos)}</div></td>
    <td style="padding:10px 0">${spark(r)}</td><td class="v">${r.pts}</td><td class="v a">${odds(r.atLeast)}</td></tr>`;
  return page(`Player forecasts · ${when}`, arg("--title-players") ?? "Top scorers v their forecast points distribution",
    `<table><tr><th></th><th>Forecast points${axis}</th><th class="r">Pts</th><th class="r">Chance</th></tr>${scorers.map(row).join("")}</table>`);
}


// --- card: scorecard (the Overview's "How the model is doing", same rules as src/views/ModelLive.tsx) ------------------
function scorecardCard() {
  const done = new Set(fpl.map((f) => f.id));
  const rows = fc.players.map((p) => {
    const fx = p.fixtures.filter((f) => f.gw === fc.deadline_gw);
    if (!fx.length || !fx.every((f) => done.has(f.fixture))) return null;
    const xp = fx.reduce((a, f) => a + (f.full?.xp ?? f.xp), 0), s = live.get(p.id) ?? {};
    const pts = s.total_points ?? 0, minutes = s.minutes ?? 0;
    if (minutes === 0 && xp < 2) return null;   // squad players the model rightly expected not to play
    return { id: p.id, name: p.name, xp, pts, minutes };
  }).filter(Boolean);
  const totXp = rows.reduce((a, r) => a + r.xp, 0), totPts = rows.reduce((a, r) => a + r.pts, 0);
  const expG = teams.reduce((a, r) => a + r.lam, 0), goals = teams.reduce((a, r) => a + r.g, 0);
  const bands = [[0, 2], [2, 3], [3, 4], [4, 5], [5, 6.5], [6.5, 99]].map(([lo, hi]) => {
    const r = rows.filter((x) => x.xp >= lo && x.xp < hi);
    return r.length >= 3 ? { xp: r.reduce((a, x) => a + x.xp, 0) / r.length, pts: r.reduce((a, x) => a + x.pts, 0) / r.length } : null;
  }).filter(Boolean);
  console.log(`scorecard: goals ${expG.toFixed(1)} exp v ${goals}; ${rows.length} players ${totXp.toFixed(0)} xP v ${totPts} pts`);
  const W = 1088, H = 560, L = 56, R = 24, T = 36, B = 48;
  const xMax = Math.max(8, Math.ceil(Math.max(...rows.map((r) => r.xp)))), yMax = Math.max(15, Math.ceil(Math.max(...rows.map((r) => r.pts)) / 5) * 5);
  const sx = (v) => L + (v / xMax) * (W - L - R), sy = (v) => H - B - (Math.max(v, -2) + 2) / (yMax + 2) * (H - T - B);
  const jit = (id) => ((id * 9301 + 49297) % 233280) / 233280 - 0.5;
  // named: the 6 biggest overperformers, the model's top 3 picks, and the 2 biggest shortfalls among xP 4.5+
  const byGap = [...rows].sort((a, b) => (b.pts - b.xp) - (a.pts - a.xp));
  const named = [...new Set([...byGap.slice(0, 6), ...[...rows].sort((a, b) => b.xp - a.xp).slice(0, 3),
    ...byGap.filter((r) => r.xp >= 4.5).slice(-2)].map((r) => r.id))];
  console.log(`scorecard labels: ${rows.filter((r) => named.includes(r.id)).map((r) => `${r.name} ${r.xp.toFixed(1)}/${r.pts}`).join(", ")}`);
  // greedy label placement: try right, left, above, below each named dot; skip a spot that overlaps a placed label
  const labels = () => {
    const placed = [], out = [];
    for (const r of rows.filter((x) => named.includes(x.id)).sort((a, b) => b.pts - a.pts)) {
      const cx = sx(r.xp), cy = sy(r.pts), w = r.name.length * 9.6, h = 20;
      const spots = [[cx + 12, cy - 10, "start"], [cx - 12 - w, cy - 10, "end"], [cx - w / 2, cy - 34, "middle"], [cx - w / 2, cy + 14, "middle"]];
      const fits = ([x0, y0]) => x0 >= L && x0 + w <= W - R && !placed.some((b) => x0 < b[0] + b[2] && b[0] < x0 + w && y0 < b[1] + b[3] && b[1] < y0 + h);
      const sp = spots.find(fits) ?? spots[0];
      placed.push([sp[0], sp[1], w, h]);
      const tx = sp[2] === "start" ? sp[0] : sp[2] === "end" ? sp[0] + w : sp[0] + w / 2;
      out.push(`<circle cx="${cx}" cy="${sy(r.pts + jit(r.id) * 0.6)}" r="6" fill="${BLUE}" stroke="${BG}" stroke-width="1.5"/>
        <text x="${tx}" y="${sp[1] + 15}" text-anchor="${sp[2]}" class="lb">${esc(r.name)}</text>`);
    }
    return out.join("");
  };
  const svg = `<svg width="${W}" height="${H}" style="display:block">
    <style>.t{font:500 14px 'Libre Franklin';fill:${FAINT}} .ax{font:600 13px 'Libre Franklin';fill:${MUTE};letter-spacing:.07em}
      .lb{font:650 17px 'Libre Franklin';fill:${INK};paint-order:stroke;stroke:${BG};stroke-width:5px;stroke-linejoin:round}</style>
    ${[...Array(Math.floor(yMax / 5) + 1).keys()].map((i) => i * 5).map((v) => `<line x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}" stroke="${RULE}"/>
      <text x="${L - 12}" y="${sy(v) + 5}" text-anchor="end" class="t">${v}</text>`).join("")}
    ${[...Array(xMax + 1).keys()].filter((v) => v % 2 === 0).map((v) => `<text x="${sx(v)}" y="${H - B + 24}" text-anchor="middle" class="t">${v}</text>`).join("")}
    <line x1="${sx(0)}" y1="${sy(0)}" x2="${sx(Math.min(xMax, yMax))}" y2="${sy(Math.min(xMax, yMax))}" stroke="${INK}" stroke-width="1.5" stroke-dasharray="6 6"/>
    ${rows.map((r) => `<circle cx="${sx(r.xp)}" cy="${sy(r.pts + jit(r.id) * 0.6)}" r="6" fill="${BLUE}" opacity="${r.minutes ? .45 : .2}" stroke="${BG}" stroke-width="1.5"/>`).join("")}
    <polyline fill="none" stroke="${ACCENT}" stroke-width="3" points="${bands.map((b) => `${sx(b.xp)},${sy(b.pts)}`).join(" ")}"/>
    ${bands.map((b) => `<circle cx="${sx(b.xp)}" cy="${sy(b.pts)}" r="7" fill="${ACCENT}" stroke="${BG}" stroke-width="2.5"/>`).join("")}
    ${labels()}
    <text x="${W - R}" y="${H - 4}" text-anchor="end" class="ax">FORECAST XP</text>
    <text x="${L - 12}" y="${T - 18}" class="ax">POINTS</text></svg>`;
  const kpi = (big, small, label) => `<div class="kpi"><div class="kv">${big}<small> v ${small}</small></div><div class="kl">${label}</div></div>`;
  return page(`Model scorecard · ${when}`, arg("--title-scorecard") ?? "Goals and FPL points v forecast",
    `<style>.kpis{display:flex;gap:56px;margin:0 0 26px} .kv{font-family:"Newsreader",serif;font-weight:600;font-size:64px;line-height:1;font-variation-settings:"opsz" 72}
      .kv small{font-size:26px;color:${MUTE};font-weight:500} .kl{font-size:15px;color:${MUTE};margin-top:6px;text-transform:uppercase;letter-spacing:.07em;font-weight:600}</style>
     <div class="kpis">${kpi(goals, expG.toFixed(1), "goals v expected")}${kpi(totPts, Math.round(totXp), `points v xP · ${rows.length} players`)}</div>
     <div class="key">${dot(`background:${BLUE};opacity:.6`)}Player</span>${dot(`background:${ACCENT}`)}Average by xP</span>
       <span><svg width="26" height="8"><line x1="0" x2="26" y1="4" y2="4" stroke="${INK}" stroke-width="1.5" stroke-dasharray="6 6"/></svg>points = xP</span></div>${svg}`);
}

// --- render --------------------------------------------------------------------------------------------------------
mkdirSync(resolve("public/share"), { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "xfpl-card-"));
const run = (a) => execFileSync(browser, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
  "--allow-file-access-from-files", `--user-data-dir=${join(tmp, "profile")}`, "--virtual-time-budget=3000", ...a],
  { encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "ignore"] });
try {
  for (const [k, make] of Object.entries({ ratings: ratingsCard, finish: finishCard, players: playersCard, scorecard: scorecardCard })) {
    const out = resolve("public/share", `results-${day}-${k}.png`), file = join(tmp, `${k}.html`);
    writeFileSync(file, make());
    const h = Number(/data-h="(\d+)"/.exec(run(["--window-size=1200,800", "--dump-dom", pathToFileURL(file).href]))?.[1]) + 20 || 1200;
    run(["--force-device-scale-factor=2", `--window-size=1200,${h}`, `--screenshot=${out}`, pathToFileURL(file).href]);
    for (let i = 0; i < 30 && !existsSync(out); i++) execFileSync(process.execPath, ["-e", "setTimeout(()=>{},500)"]);
    if (!existsSync(out)) die(`browser wrote no screenshot for ${k}`);
    console.log(`results-card: -> ${out}`);
  }
} finally { try { rmSync(tmp, { recursive: true, force: true }); } catch {} }
