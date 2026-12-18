// Festive card (1200 px wide, 2x), same print design as reddit-card.mjs: the top 10 by expected points over the next
// three gameweeks, each with the combined points distribution of those fixtures (full model: chance of starting included).
// Written to public/share/gw<NN>-<NN+2>-festive.png (git-ignored). Run by hand: `node scripts/festive-card.mjs` (--open to view).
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
const GWS = [gw, gw + 1, gw + 2];
const out = resolve("public/share", `gw${String(gw).padStart(2, "0")}-${String(gw + 2).padStart(2, "0")}-festive.png`);

const browser = [
  process.env.XFPL_BROWSER,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/chromium", "/usr/bin/google-chrome",
].find((p) => p && existsSync(p)) ?? die("no Chrome or Edge found (set XFPL_BROWSER)");

// --- the numbers ---------------------------------------------------------------------------------------------------
const team = new Map(fc.teams.map((t) => [t.id, t.short]));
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
  const fx = pl.fixtures.filter((f) => GWS.includes(f.gw));
  if (!fx.length) return null;
  const pmf = gwPmf(fx);
  const at = (pred) => pmf.p.reduce((s, v, i) => s + (pred(pmf.lo + i) ? v : 0), 0);
  return {
    id: pl.id, name: pl.name, team: team.get(pl.team), pos: pl.pos, price: pl.price, own: pl.own,
    chance: pl.status !== "a" ? pl.chance_next : null,
    xp: fx.reduce((s, f) => s + (f.full?.xp ?? f.xp), 0),
    pStart: fx.find((f) => f.gw === gw)?.p_start ?? 0,
    pmf, hi: at((x) => x >= 20), lo: at((x) => x <= 8),
    opp: fx.map((f) => `${team.get(f.opp)} (${f.home ? "H" : "A"})`).join(" · "),
  };
}).filter(Boolean).sort((a, b) => b.xp - a.xp);
const top = rows.slice(0, 10);
if (top.length < 10) die("too few players");
// Differentials: under 10% owned among the top 100k managers (last deadline's teams; missing = 0), at least 75% to start
// the first of the three gameweeks, started both of their last two (FPL history; guards against rotation), not in the top 10.
const top100k = new Map((elite?.players ?? []).map((p) => [p.id, p.top100k_own]));
async function startedLastTwo(id) {
  const j = await (await fetch(`https://fantasy.premierleague.com/api/element-summary/${id}/`)).json();
  const h = j.history.filter((x) => x.round < gw);
  const rounds = [...new Set(h.map((x) => x.round))].sort((a, b) => a - b).slice(-2);
  return rounds.length === 2 && rounds.every((rd) => h.some((x) => x.round === rd && x.starts > 0));
}
const diffs = [];
for (const r of rows.filter((r) => (elite ? top100k.get(r.id) ?? 0 : r.own / 100) < 0.10 && r.pStart >= 0.75 && !top.includes(r))) {
  if (diffs.length >= 10) break;
  if (await startedLastTwo(r.id)) diffs.push(r); else console.log(`skip ${r.name}: did not start both of the last two`);
}
if (diffs.length < 10) die("too few differentials");
// --- the card ------------------------------------------------------------------------------------------------------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const font = (p) => pathToFileURL(resolve("node_modules/@fontsource-variable", p)).href;
const deadline = new Date(fc.deadline_utc.replace(/Z$/, ":00Z"));
const when = deadline.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const pct = (v) => (v < 0.005 ? "<1%" : `${Math.round(v * 100)}%`);

// Print-edition palette (src/styles.css, light theme).
const BG = "#f4f0e6", INK = "#1c1915", MUTE = "#5a5246", FAINT = "#877d6d", RULE = "#d8d0bd", ACCENT = "#b3361c",
  PMF = ["#c3b9a5", "#7d93a6", "#b3361c"], POS = { GKP: "#96700f", DEF: "#2a5f8f", MID: "#6b4a8f", FWD: "#b3361c" };
// Combined points distribution as bars from 0 to 40+ (one bar per point): 0-9 sand, 10-19 blue-grey, 20+ vermilion.
const LO = 0, HI = 40, BW = 6, BH = 40;
function spark(pmf, ymax) {
  const bins = new Array(HI - LO + 1).fill(0);
  pmf.p.forEach((v, i) => { bins[Math.min(HI, Math.max(LO, pmf.lo + i)) - LO] += v; });
  const bars = bins.map((v, i) => {
    const h = Math.max(v > 0.0005 ? 1 : 0, Math.min(BH, (v / ymax) * BH));
    return `<rect x="${i * BW}" y="${BH - h}" width="${BW - 1}" height="${h}" fill="${PMF[LO + i >= 20 ? 2 : LO + i >= 10 ? 1 : 0]}"/>`;
  }).join("");
  return `<svg width="${bins.length * BW}" height="${BH + 1}" viewBox="0 0 ${bins.length * BW} ${BH + 1}">`
    + `<line x1="0" x2="${bins.length * BW}" y1="${BH + .5}" y2="${BH + .5}" stroke="${RULE}"/>${bars}</svg>`;
}
const axis = `<div class="axis">${[0, 10, 20, 30, 40].map((v) => `<span style="left:${(v - LO) * BW + (BW - 1) / 2}px">${v === 40 ? "40+" : v}</span>`).join("")}</div>`;
const peaks = [...top, ...diffs].map((r) => Math.max(...r.pmf.p)).sort((a, b) => a - b);
const ymax = peaks[peaks.length - 1] ?? 0.1;

const row = (r, i, diff) => `<tr>
  <td class="rk">${i + 1}</td>
  <td class="n"><span class="chip" style="color:${POS[r.pos]}">${esc(r.pos)}</span> ${esc(r.name)}${r.chance != null ? ` <em>${r.chance}%</em>` : ""}<div>${esc(r.team)} · £${r.price.toFixed(1)}m · ${esc(r.opp)}</div></td>
  <td class="o">${r.own.toFixed(1)}%${diff && elite ? `<div>${pct(top100k.get(r.id) ?? 0)} top 100k</div>` : ""}</td>
  <td class="x">${r.xp.toFixed(1)}</td>
  <td class="d">${spark(r.pmf, ymax)}</td>
  <td class="h">${pct(r.hi)}</td>
  <td class="b">${pct(r.lo)}</td></tr>`;
const head = (first) => `<tr><th></th><th class="l">${first}</th><th>Owned</th><th>xP</th><th class="dh">Points distribution${axis}</th><th>20+</th><th>≤8</th></tr>`;

const STYLE = `<style>
@font-face { font-family: "Newsreader"; src: url("${font("newsreader/files/newsreader-latin-opsz-normal.woff2")}") format("woff2"); font-weight: 200 800; }
@font-face { font-family: "Newsreader"; src: url("${font("newsreader/files/newsreader-latin-opsz-italic.woff2")}") format("woff2"); font-weight: 200 800; font-style: italic; }
@font-face { font-family: "Libre Franklin"; src: url("${font("libre-franklin/files/libre-franklin-latin-wght-normal.woff2")}") format("woff2"); font-weight: 100 900; }
html, body { margin: 0; width: 1200px; }
body { background: ${BG}; color: ${INK}; font-family: "Libre Franklin", sans-serif; box-sizing: border-box; padding: 40px 56px 34px; }
.mast { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px double ${INK}; padding-bottom: 12px; }
.word { font-family: "Newsreader", serif; font-size: 34px; font-weight: 600; letter-spacing: -.02em; font-variation-settings: "opsz" 72; line-height: 1; }
.word i { color: ${ACCENT}; font-weight: 500; }
.tag { font-family: "Newsreader", serif; font-style: italic; font-size: 16px; color: ${MUTE}; }
.kicker { display: inline-block; margin-top: 26px; border-top: 1px solid ${INK}; padding-top: 7px; text-transform: uppercase;
  letter-spacing: .09em; font-size: 14px; font-weight: 650; color: ${ACCENT}; }
h1 { font-family: "Newsreader", serif; font-weight: 500; font-size: 58px; line-height: 1.04; margin: 10px 0 8px; letter-spacing: -.01em; font-variation-settings: "opsz" 72; }
.sub { font-family: "Newsreader", serif; font-size: 21px; color: ${MUTE}; margin: 0 0 24px; line-height: 1.42; }
h2 { font-family: "Newsreader", serif; font-weight: 550; font-size: 26px; margin: 26px 0 0; padding-top: 10px; border-top: 2px solid ${INK}; font-variation-settings: "opsz" 36; }
h2 small { font-family: "Libre Franklin", sans-serif; text-transform: uppercase; letter-spacing: .07em; font-size: 12px; font-weight: 600; color: ${MUTE}; margin-left: 12px; }
table { width: 100%; border-collapse: collapse; margin-top: 8px; border-bottom: 1px solid ${INK}; }
th { font-size: 12px; color: ${MUTE}; font-weight: 600; text-transform: uppercase; letter-spacing: .07em; text-align: right; padding: 0 0 6px 12px; vertical-align: bottom; box-shadow: inset 0 -1px 0 ${INK}; }
th.l { text-align: left; padding-left: 0; }
th.dh { text-align: left; padding-left: 18px; }
.axis { position: relative; height: 16px; margin-top: 2px; text-transform: none; letter-spacing: 0; }
.axis span { position: absolute; transform: translateX(-50%); font-size: 12px; color: ${FAINT}; font-weight: 500; }
td { padding: 8px 0 8px 12px; border-top: 1px solid ${RULE}; font-size: 20px; font-variant-numeric: tabular-nums; vertical-align: middle; }
tr:first-child td { border-top: 0; }
td.rk { color: ${FAINT}; font-size: 16px; width: 24px; padding-left: 0; font-family: "Newsreader", serif; }
td.n { font-weight: 600; padding-left: 4px; }
td.n div, td.o div { font-weight: 400; color: ${MUTE}; font-size: 14px; margin-top: 2px; }
td.n em { font-style: normal; font-size: 12px; font-weight: 700; color: ${BG}; background: ${ACCENT}; padding: 1px 5px; vertical-align: 3px; }
.chip { display: inline-block; font-size: 11px; font-weight: 700; letter-spacing: .06em; padding: 0 5px; line-height: 18px; box-shadow: inset 0 0 0 1px currentColor; vertical-align: 3px; margin-right: 4px; }
td.o { text-align: right; color: ${MUTE}; font-size: 18px; width: 100px; }
td.x { text-align: right; font-family: "Newsreader", serif; font-weight: 600; font-size: 26px; color: ${INK}; width: 56px; }
td.d { width: 246px; padding-left: 18px; line-height: 0; }
td.h { text-align: right; color: ${ACCENT}; font-weight: 650; width: 56px; }
td.b { text-align: right; color: ${FAINT}; width: 56px; }
.foot { display: flex; justify-content: flex-end; margin-top: 10px; }
.url { font-family: "Newsreader", serif; font-size: 30px; font-weight: 600; color: ${INK}; white-space: nowrap; font-variation-settings: "opsz" 72; }
.url i { color: ${ACCENT}; font-style: normal; }
</style>`;

const parts = {
  "": { h1: `Gameweeks ${GWS[0]}–${GWS[2]}`, body: `<table>${head("Player")}${top.map((r, i) => row(r, i)).join("")}</table>` },
  "-diffs": { h1: `Gameweeks ${GWS[0]}–${GWS[2]}: differentials`, body: `<table>${head("Player")}${diffs.map((r, i) => row(r, i, true)).join("")}</table>` },
};
const page = ({ h1, sub, body }) => `<!doctype html><html lang="en"><head><meta charset="UTF-8" />${STYLE}</head><body>
<div class="mast"><div class="word">Quantitative <i>FPL</i></div><div class="tag">Forecasting points distributions to personalise your strategy</div></div>
<div class="kicker">Gameweek ${gw} · deadline ${esc(when)}</div>
<h1>${h1}</h1>${sub ? `<p class="sub">${sub}</p>` : ""}
${body}
<div class="foot"><span class="url">quantfpl<i>.com</i></span></div>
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
for (const f of written) console.log(`festive-card: GW${GWS[0]}-${GWS[2]} -> ${f}`);
if (process.argv.includes("--open") && process.platform === "win32") spawn("cmd", ["/c", "start", "", out], { detached: true });
