// Weekly share card (1200x630 PNG) from public/data/forecast.json: top captain picks and low-owned differentials for the
// next deadline, plus the track record against FPL's own forecasts. Written to public/share/gw<NN>.png (git-ignored);
// vite.config.ts uses it as the home page's og:image when it exists. Rendered with headless Edge or Chrome.
// Never fails the build: on any problem it warns and exits 0, and the site keeps the static og.png.
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";

const warn = (m) => { console.warn(`share-card: ${m}; keeping og.png`); process.exit(0); };
const fcPath = resolve("public/data/forecast.json");
if (!existsSync(fcPath)) warn("no public/data/forecast.json");
const fc = JSON.parse(readFileSync(fcPath, "utf8"));
const gw = fc.deadline_gw;
const outDir = resolve("public/share");
const out = join(outDir, `gw${String(gw).padStart(2, "0")}.png`);
const force = process.argv.includes("--force");
const inputs = [fcPath, resolve("public/data/track_record.json"), resolve("scripts/share-card.mjs")].filter(existsSync);
if (!force && existsSync(out) && inputs.every((f) => statSync(f).mtimeMs <= statSync(out).mtimeMs)) {
  console.log(`share-card: ${out} is up to date`);
  process.exit(0);
}

const browser = [
  process.env.XFPL_BROWSER,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",   // before Edge: Edge's launcher exits before the file is written
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/chromium", "/usr/bin/google-chrome",
].find((p) => p && existsSync(p));
if (!browser) warn("no Edge or Chrome found (set XFPL_BROWSER)");

// --- the numbers ---------------------------------------------------------------------------------------------------
const team = new Map(fc.teams.map((t) => [t.id, t.short]));
// Full-model points distribution for the gameweek: convolve the fixtures' pmfs (double gameweeks).
function gwPmf(fixtures) {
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
  const xp = fx.reduce((s, f) => s + (f.full?.xp ?? f.xp), 0);
  const pmf = gwPmf(fx);
  const p10 = pmf.p.reduce((s, v, i) => s + (pmf.lo + i >= 10 ? v : 0), 0);
  // Spelled out (H)/(A): the card is for people who don't know the site's capitals-are-home convention.
  const opp = fx.map((f) => `v ${team.get(f.opp)} (${f.home ? "H" : "A"})`).join(", ");
  return { name: pl.name, team: team.get(pl.team), pos: pl.pos, price: pl.price, own: pl.own, xp, p10, opp };
}).filter(Boolean).sort((a, b) => b.xp - a.xp);
if (rows.length < 8) warn(`only ${rows.length} players with a GW${gw} fixture`);
const captains = rows.slice(0, 5);
const diffs = rows.filter((r) => r.own < 10 && !captains.includes(r)).slice(0, 5);

let record = "";
const trPath = resolve("public/data/track_record.json");
if (existsSync(trPath)) {
  const tr = JSON.parse(readFileSync(trPath, "utf8")).gameweeks ?? [];
  const scored = tr.filter((g) => g.model && g.fpl_same);
  if (scored.length) {
    const wins = scored.filter((g) => g.model.mae < g.fpl_same.mae).length;
    record = `Track record: lower error than FPL's own forecast in ${wins} of ${scored.length} gameweeks`;
  }
}

// --- the card ------------------------------------------------------------------------------------------------------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const font = (p) => pathToFileURL(resolve("node_modules/@fontsource-variable", p)).href;
const deadline = new Date(fc.deadline_utc.replace(/Z$/, ":00Z"));
const when = deadline.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const pct = (v) => (v < 0.005 ? "<1%" : `${Math.round(v * 100)}%`);
const row = (r) => `<tr><td class="n">${esc(r.name)} <span>${esc(r.team)} · ${esc(r.opp)}</span></td>`
  + `<td class="x">${r.xp.toFixed(1)}</td><td class="h">${pct(r.p10)}</td></tr>`;
const drow = (r) => `<tr><td class="n">${esc(r.name)} <span>${esc(r.team)} · ${r.own.toFixed(1)}% owned</span></td>`
  + `<td class="x">${r.xp.toFixed(1)}</td><td class="h">${pct(r.p10)}</td></tr>`;

// Print-edition palette (src/styles.css, light): newsprint, ink, one vermilion accent.
const INK = "#1c1915", MUTE = "#5a5246", FAINT = "#877d6d", RULE = "#d8d0bd", ACCENT = "#b3361c";
const html = `<!doctype html><html lang="en"><head><meta charset="UTF-8" /><style>
@font-face { font-family: "Newsreader"; src: url("${font("newsreader/files/newsreader-latin-opsz-normal.woff2")}") format("woff2"); font-weight: 200 800; }
@font-face { font-family: "Newsreader"; src: url("${font("newsreader/files/newsreader-latin-opsz-italic.woff2")}") format("woff2"); font-weight: 200 800; font-style: italic; }
@font-face { font-family: "Libre Franklin"; src: url("${font("libre-franklin/files/libre-franklin-latin-wght-normal.woff2")}") format("woff2"); font-weight: 100 900; }
html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
body { background: #f4f0e6; color: ${INK}; font-family: "Libre Franklin", sans-serif; box-sizing: border-box; padding: 36px 60px 30px; display: flex; flex-direction: column; }
.mast { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px double ${INK}; padding-bottom: 10px; }
.word { font-family: "Newsreader", serif; font-size: 34px; font-weight: 600; letter-spacing: -.02em; font-variation-settings: "opsz" 72; line-height: 1; }
.word i { color: ${ACCENT}; font-weight: 500; }
.kicker { text-transform: uppercase; letter-spacing: .09em; font-size: 15px; font-weight: 650; color: ${ACCENT}; }
h1 { font-family: "Newsreader", serif; font-weight: 500; font-size: 50px; margin: 16px 0 14px; letter-spacing: -.01em; font-variation-settings: "opsz" 72; line-height: 1.05; }
.cols { display: flex; gap: 44px; flex: 1; }
.col { flex: 1; border-top: 2px solid ${INK}; padding-top: 8px; }
h2 { font-family: "Newsreader", serif; font-weight: 550; font-size: 22px; margin: 0 0 4px; }
h2 small { font-family: "Libre Franklin", sans-serif; text-transform: uppercase; letter-spacing: .07em; font-size: 11px; font-weight: 600; color: ${MUTE}; margin-left: 8px; }
table { width: 100%; border-collapse: collapse; }
th { font-size: 11px; color: ${MUTE}; font-weight: 600; text-transform: uppercase; letter-spacing: .07em; text-align: right; padding: 0 0 5px; box-shadow: inset 0 -1px 0 ${INK}; }
th:first-child { text-align: left; }
td { padding: 8px 0; border-top: 1px solid ${RULE}; font-size: 20px; font-variant-numeric: tabular-nums; }
tr:nth-child(2) td { border-top: 0; }
td.n { font-weight: 600; } td.n span { font-weight: 400; color: ${MUTE}; font-size: 14px; margin-left: 6px; }
td.x { text-align: right; font-family: "Newsreader", serif; font-weight: 600; font-size: 23px; width: 64px; }
td.h { text-align: right; color: ${ACCENT}; font-weight: 650; width: 70px; }
.foot { display: flex; justify-content: space-between; align-items: baseline; border-top: 1px solid ${INK}; padding-top: 10px; font-size: 15px; color: ${MUTE}; }
.url { font-family: "Newsreader", serif; font-size: 26px; font-weight: 600; color: ${INK}; font-variation-settings: "opsz" 72; }
.url i { color: ${ACCENT}; font-style: normal; }
</style></head><body>
<div class="mast"><div class="word">Quantitative <i>FPL</i></div><div class="kicker">Gameweek ${gw} · deadline ${esc(when)}</div></div>
<h1>The model's GW${gw} picks</h1>
<div class="cols">
  <div class="col"><h2>Captain shortlist</h2><table><tr><th>Player · opponent</th><th>xP</th><th>10+ pts</th></tr>${captains.map(row).join("")}</table></div>
  <div class="col"><h2>Differentials<small>under 10% owned</small></h2><table><tr><th>Player</th><th>xP</th><th>10+ pts</th></tr>${diffs.map(drow).join("")}</table></div>
</div>
<div class="foot"><span>${esc(record)}</span><span class="url">quantfpl<i>.com</i></span></div>
</body></html>`;

// --- render --------------------------------------------------------------------------------------------------------
mkdirSync(outDir, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "xfpl-card-"));
const page = join(tmp, "card.html");
writeFileSync(page, html);
try {
  execFileSync(browser, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--allow-file-access-from-files",
    `--user-data-dir=${join(tmp, "profile")}`, "--window-size=1200,630", "--virtual-time-budget=3000",
    `--screenshot=${out}`, pathToFileURL(page).href], { stdio: "ignore", timeout: 60000 });
  // Edge hands off to a running process and returns early: wait up to 15 s for the file.
  for (let i = 0; i < 30 && !existsSync(out); i++) execFileSync(process.execPath, ["-e", "setTimeout(()=>{},500)"]);
} catch (e) {
  warn(`render failed (${e.message.split("\n")[0]})`);
} finally {
  try { rmSync(tmp, { recursive: true, force: true }); } catch {}
}
if (!existsSync(out)) warn("browser wrote no screenshot");
console.log(`share-card: GW${gw} -> ${out}`);
