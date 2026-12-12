// Tall prediction card for Reddit/X/Discord (1200 px wide, rendered at 2x): the model's top 10 for the next deadline and
// 5 under-the-radar picks (under 10% owned among the top 10k managers), each with its full points distribution, plus the site link.
// Written to public/share/gw<NN>-card.png, plus -1-top10 and -2-radar halves for X/Bluesky (git-ignored). Run by hand: `npm run reddit-card` (add --open to view it).
import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { execFileSync, spawn } from "node:child_process";

const die = (m) => { console.error(`reddit-card: ${m}`); process.exit(1); };
const read = (p) => (existsSync(resolve(p)) ? JSON.parse(readFileSync(resolve(p), "utf8")) : null);
const fc = read("public/data/forecast.json") ?? die("no public/data/forecast.json (run npm run sync-data)");
const elite = read("public/data/elite_ownership.json");
const gw = fc.deadline_gw;
const out = resolve("public/share", `gw${String(gw).padStart(2, "0")}-card.png`);

const browser = [
  process.env.XFPL_BROWSER,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/chromium", "/usr/bin/google-chrome",
].find((p) => p && existsSync(p)) ?? die("no Chrome or Edge found (set XFPL_BROWSER)");

// --- the numbers ---------------------------------------------------------------------------------------------------
const team = new Map(fc.teams.map((t) => [t.id, t.short]));
const top10k = new Map((elite?.players ?? []).map((p) => [p.id, p.top10k_own]));
function gwPmf(fixtures) {            // convolve the fixtures' full-model pmfs (double gameweeks)
  let lo = 0, p = [1];
  for (const f of fixtures) {
    const m = (f.full ?? f).pmf;
    const q = new Array(p.length + m.p.length - 1).fill(0);
    p.forEach((a, i) => m.p.forEach((b, j) => { q[i + j] += a * b; }));
    lo += m.lo; p = q;
  }
  return { lo, p };
}
const rows = fc.players.map((pl) => {
  const fx = pl.fixtures.filter((f) => f.gw === gw);
  if (!fx.length) return null;
  const pmf = gwPmf(fx);
  const at = (pred) => pmf.p.reduce((s, v, i) => s + (pred(pmf.lo + i) ? v : 0), 0);
  return {
    id: pl.id, name: pl.name, team: team.get(pl.team), pos: pl.pos, price: pl.price, own: pl.own,
    chance: pl.status !== "a" ? pl.chance_next : null,
    xp: fx.reduce((s, f) => s + (f.full?.xp ?? f.xp), 0),
    pmf, p10: at((x) => x >= 10), blank: at((x) => x <= 2),
    pStart: Math.max(...fx.map((f) => f.p_start ?? 0)),
    opp: fx.map((f) => `${team.get(f.opp)} (${f.home ? "H" : "A"})`).join(", "),
  };
}).filter(Boolean).sort((a, b) => b.xp - a.xp);
const top = rows.slice(0, 10);
// Under the radar: few of the top 10k managers own them (last gameweek's teams; a player missing from that file is owned
// by none of them), with at least a 75% chance of starting (the availability model cannot tell an injury absence from
// being dropped, docs/FUTURE_WORK.md in xFPL), ranked by chance of 10+ points (upside), then xP. Without the elite file, fall back to overall ownership.
const elite10k = (r) => (elite ? top10k.get(r.id) ?? 0 : r.own / 100);
const diffs = rows.filter((r) => elite10k(r) < 0.10 && r.pStart >= 0.75 && !top.includes(r))
  .sort((a, b) => b.p10 - a.p10 || b.xp - a.xp).slice(0, 5);
if (top.length < 10 || diffs.length < 5) die(`too few players with a GW${gw} fixture`);

// --- the card ------------------------------------------------------------------------------------------------------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const font = (p) => pathToFileURL(resolve("node_modules/@fontsource-variable", p)).href;
const deadline = new Date(fc.deadline_utc.replace(/Z$/, ":00Z"));
const when = deadline.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const pct = (v) => (v < 0.005 ? "<1%" : `${Math.round(v * 100)}%`);

// Points distribution as bars from -2 to 20+ (one bar per point). Amber from 10 up; tick marks at 0, 5, 10, 15, 20.
const LO = -2, HI = 20, BW = 9, BH = 40;
function spark(pmf, ymax) {
  const bins = new Array(HI - LO + 1).fill(0);
  pmf.p.forEach((v, i) => { bins[Math.min(HI, Math.max(LO, pmf.lo + i)) - LO] += v; });
  const bars = bins.map((v, i) => {
    const h = Math.max(v > 0.0005 ? 1 : 0, Math.min(BH, (v / ymax) * BH));
    return `<rect x="${i * BW}" y="${BH - h}" width="${BW - 1.5}" height="${h}" fill="${LO + i >= 10 ? "#c9861a" : "#0b6e4f"}"/>`;
  }).join("");
  return `<svg width="${bins.length * BW}" height="${BH + 1}" viewBox="0 0 ${bins.length * BW} ${BH + 1}">`
    + `<line x1="0" x2="${bins.length * BW}" y1="${BH + .5}" y2="${BH + .5}" stroke="#cfc8bb"/>${bars}</svg>`;
}
const axis = `<div class="axis">${[0, 5, 10, 15, 20].map((v) => `<span style="left:${(v - LO) * BW + (BW - 1.5) / 2}px">${v === 20 ? "20+" : v}</span>`).join("")}</div>`;
// One y-scale for the whole card, so heights compare across players: the 98th percentile of the tallest bars.
const peaks = [...top, ...diffs].map((r) => Math.max(...r.pmf.p.slice(Math.max(0, LO - r.pmf.lo)))).sort((a, b) => a - b);
const ymax = peaks[Math.floor(peaks.length * 0.98)] ?? 0.4;

const row = (r, i, diff) => `<tr>
  <td class="rk">${i + 1}</td>
  <td class="n">${esc(r.name)}${r.chance != null ? ` <em>${r.chance}%</em>` : ""}<div>${esc(r.pos)} · ${esc(r.team)} · £${r.price.toFixed(1)}m · v ${esc(r.opp)}</div></td>
  <td class="o">${r.own.toFixed(1)}%${diff && elite ? `<div>${pct(elite10k(r))} top 10k</div>` : ""}</td>
  <td class="x">${r.xp.toFixed(1)}</td>
  <td class="d">${spark(r.pmf, ymax)}</td>
  <td class="h">${pct(r.p10)}</td>
  <td class="b">${pct(r.blank)}</td></tr>`;
const head = (first) => `<tr><th></th><th class="l">${first}</th><th>Owned</th><th>xP</th><th class="dh">Points distribution${axis}</th><th>10+</th><th>≤2</th></tr>`;

const STYLE = `<style>
@font-face { font-family: "Newsreader"; src: url("${font("newsreader/files/newsreader-latin-opsz-normal.woff2")}") format("woff2"); font-weight: 200 800; }
@font-face { font-family: "Newsreader"; src: url("${font("newsreader/files/newsreader-latin-opsz-italic.woff2")}") format("woff2"); font-weight: 200 800; font-style: italic; }
@font-face { font-family: "Inter"; src: url("${font("inter/files/inter-latin-wght-normal.woff2")}") format("woff2"); font-weight: 100 900; }
html, body { margin: 0; width: 1200px; }
body { background: #f7f5f0; color: #1a1714; font-family: "Inter", sans-serif; box-sizing: border-box; padding: 44px 56px 36px; }
.top { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid #cfc8bb; padding-bottom: 14px; }
.kicker { font-size: 18px; letter-spacing: .14em; text-transform: uppercase; color: #0b6e4f; font-weight: 600; }
.word { font-family: "Newsreader", serif; font-size: 34px; font-weight: 500; letter-spacing: -.01em; }
.word i { color: #0b6e4f; font-weight: 400; }
h1 { font-family: "Newsreader", serif; font-weight: 500; font-size: 54px; margin: 18px 0 4px; letter-spacing: -.02em; }
.sub { font-size: 18px; color: #5d5850; margin: 0 0 22px; line-height: 1.45; }
h2 { font-size: 16px; letter-spacing: .12em; text-transform: uppercase; color: #5d5850; font-weight: 600; margin: 26px 0 4px; }
table { width: 100%; border-collapse: collapse; }
th { font-size: 13px; color: #8a8378; font-weight: 500; text-align: right; padding: 0 0 4px 12px; vertical-align: bottom; }
th.l { text-align: left; padding-left: 0; }
th.dh { text-align: left; padding-left: 18px; }
.axis { position: relative; height: 16px; margin-top: 2px; }
.axis span { position: absolute; transform: translateX(-50%); font-size: 12px; color: #8a8378; }
td { padding: 7px 0 7px 12px; border-top: 1px solid #e4ded3; font-size: 21px; font-variant-numeric: tabular-nums; vertical-align: middle; }
td.rk { color: #8a8378; font-size: 16px; width: 24px; padding-left: 0; }
td.n { font-weight: 600; padding-left: 4px; }
td.n div, td.o div { font-weight: 400; color: #5d5850; font-size: 14px; margin-top: 1px; }
td.n em { font-style: normal; font-size: 13px; font-weight: 600; color: #fff; background: #b8452f; border-radius: 4px; padding: 1px 5px; vertical-align: 3px; }
td.o { text-align: right; color: #5d5850; font-size: 18px; width: 90px; }
td.x { text-align: right; font-weight: 700; color: #0b6e4f; width: 52px; }
td.d { width: 208px; padding-left: 18px; line-height: 0; }
td.h { text-align: right; color: #b06f10; font-weight: 600; width: 52px; }
td.b { text-align: right; color: #8a8378; width: 52px; }
.key { margin-top: 18px; font-size: 15px; color: #5d5850; line-height: 1.5; }
.key b { color: #0b6e4f; } .key i { font-style: normal; color: #b06f10; font-weight: 600; }
.foot { display: flex; justify-content: space-between; align-items: center; gap: 32px; border-top: 1px solid #cfc8bb; margin-top: 18px; padding-top: 16px; font-size: 16px; color: #5d5850; line-height: 1.45; }
.foot b { color: #1a1714; font-weight: 600; }
.url { font-family: "Newsreader", serif; font-size: 30px; font-weight: 600; color: #0b6e4f; white-space: nowrap; }
</style>`;

// Three images: the whole card (Reddit), and the two halves for X/Bluesky, where tall images are cropped in the timeline.
const KEY_BASE = `<b>xP</b> expected points · bars: chance of each score from −2 to 20+, <i>amber = 10+</i> (haul) ·
<b>10+</b> chance of a haul · <b>≤2</b> chance of a blank · red tag: FPL chance of playing`;
const KEY_RADAR = ` · top 10k: ownership among the top 10,000 managers at last gameweek's deadline · likely starters: at least a 75% chance of starting`;
const TOP = `<table>${head("Player")}${top.map((r, i) => row(r, i, false)).join("")}</table>`;
const RADAR = `<table>${head("Player")}${diffs.map((r, i) => row(r, i, true)).join("")}</table>`;
const RADAR_H2 = "5 under the radar · best haul odds, under 10% owned in the top 10k, likely starters";
const parts = {
  "": { h1: "Not just xP: the whole distribution",
        sub: `A statistical model gives every player a full probability distribution for the gameweek, not a single number.
The same xP can hide a steady 4-pointer or a boom-or-bust haul merchant.`,
        body: `<h2>Top 10 by expected points</h2>${TOP}<h2>${RADAR_H2}</h2>${RADAR}`, key: KEY_BASE + KEY_RADAR },
  "-1-top10": { h1: "Top 10 by expected points",
        sub: `Every player gets a full probability distribution for the gameweek, not a single number.
The same xP can hide a steady 4-pointer or a boom-or-bust haul merchant.`,
        body: TOP, key: KEY_BASE },
  "-2-radar": { h1: "5 under the radar",
        sub: `Few of the top 10,000 managers own them (under 10%), the model makes them likely starters (75%+),
and they have the best chance of a 10+ point haul.`,
        body: RADAR, key: KEY_BASE + KEY_RADAR },
};
const page = ({ h1, sub, body, key }) => `<!doctype html><html lang="en"><head><meta charset="UTF-8" />${STYLE}</head><body>
<div class="top"><div class="kicker">Gameweek ${gw} · deadline ${esc(when)}</div><div class="word">Quantitative <i>FPL</i></div></div>
<h1>${h1}</h1><p class="sub">${sub}</p>
${body}
<div class="key">${key}.</div>
<div class="foot"><span>Free · every player, every fixture, full distributions · updated before each deadline</span><span class="url">quantfpl.com</span></div>
<script>document.body.dataset.h = Math.ceil(document.documentElement.scrollHeight);</script>
</body></html>`;

// --- render: measure each page's height, then screenshot at 2x ------------------------------------------------------
mkdirSync(resolve("public/share"), { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "xfpl-card-"));
const run = (args) => execFileSync(browser, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
  "--allow-file-access-from-files", `--user-data-dir=${join(tmp, "profile")}`, "--virtual-time-budget=3000", ...args],
  { encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "ignore"] });
const written = [];
try {
  for (const [suffix, part] of Object.entries(parts)) {
    const file = out.replace(/\.png$/, `${suffix}.png`);
    const html = join(tmp, `card${suffix}.html`);
    writeFileSync(html, page(part));
    const dom = run(["--window-size=1200,800", "--dump-dom", pathToFileURL(html).href]);
    const height = Number(/data-h="(\d+)"/.exec(dom)?.[1]) + 24 || 1800;
    run(["--force-device-scale-factor=2", `--window-size=1200,${height}`, `--screenshot=${file}`, pathToFileURL(html).href]);
    for (let i = 0; i < 30 && !existsSync(file); i++) execFileSync(process.execPath, ["-e", "setTimeout(()=>{},500)"]);
    if (!existsSync(file)) die(`browser wrote no screenshot for ${file}`);
    written.push(file);
  }
} finally {
  try { rmSync(tmp, { recursive: true, force: true }); } catch {}
}
for (const f of written) console.log(`reddit-card: GW${gw} -> ${f}`);
if (process.argv.includes("--open") && process.platform === "win32") spawn("cmd", ["/c", "start", "", out], { detached: true });
