// Copy the newest forecast JSON from the research repo (../xFPL/data/forecasts) to public/data/forecast.json.
// Forecast files are data, not code: public/data is gitignored.
import { readdirSync, copyFileSync, mkdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";

const src = resolve(process.env.XFPL_FORECASTS ?? "../xFPL/data/forecasts");
const dst = resolve("public/data");
mkdirSync(dst, { recursive: true });
if (!existsSync(src)) {
  console.warn(`sync-data: ${src} not found; keeping public/data as it is`);
  process.exit(0);
}
const files = readdirSync(src).filter((f) => /^forecast_.*\.json$/.test(f)).sort((a, b) => {
  // newest deadline, then newest snapshot: forecast_<season>_gw<NN>_<snapshot>.json sorts lexically
  return a < b ? -1 : 1;
});
if (!files.length) {
  console.warn("sync-data: no forecast files found");
  process.exit(0);
}
let latest = files[files.length - 1];
// Between forecasts, xFPL/analysis/37_flags_refresh.py re-applies newer FPL flags to the same deadline's forecast:
// flags_<season>_gw<NN>_<snapshot>.json. Use the newest one for this forecast's deadline, if newer than the forecast.
const m = /^forecast_(.+_gw\d+)_(\d{8}T\d{6}Z)\.json$/.exec(latest);
if (m) {
  const flags = readdirSync(src).filter((f) => f.startsWith(`flags_${m[1]}_`) && f.endsWith(".json")).sort();
  const newest = flags[flags.length - 1];
  if (newest && newest.slice(-21, -5) > m[2]) latest = newest;
}
copyFileSync(join(src, latest), join(dst, "forecast.json"));
console.log(`sync-data: ${latest} -> public/data/forecast.json`);

// stats sheet: newest stats_<season>.json -> public/data/stats.json
const stats = readdirSync(src).filter((f) => /^stats_.*\.json$/.test(f)).sort();
if (stats.length) {
  copyFileSync(join(src, stats[stats.length - 1]), join(dst, "stats.json"));
  console.log(`sync-data: ${stats[stats.length - 1]} -> public/data/stats.json`);
}

// evidence (validation results), the live track record, top-10k/100k ownership (pipeline/12_fetch_elite_ownership.py)
// and the predicted league table (analysis/47_export_league_table.py)
for (const f of ["evidence.json", "track_record.json", "elite_ownership.json", "league_table.json"]) {
  if (existsSync(join(src, f))) {
    copyFileSync(join(src, f), join(dst, f));
    console.log(`sync-data: ${f} -> public/data/${f}`);
  }
}
