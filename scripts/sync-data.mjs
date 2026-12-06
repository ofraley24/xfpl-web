// Copy the newest forecast JSON from the research repo (../xFPL/data/forecasts) to public/data/forecast.json.
// Forecast files are data, not code: public/data is gitignored.
// If there is no research repo data (a fresh clone, CI, a cloud session) and no forecast yet, fall back to the
// committed SYNTHETIC sample in fixtures/sample/ so the site still builds and runs. Never overrides real data.
import { readdirSync, copyFileSync, mkdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";

const src = resolve(process.env.XFPL_FORECASTS ?? "../xFPL/data/forecasts");
const dst = resolve("public/data");
mkdirSync(dst, { recursive: true });
function useSampleIfEmpty() {
  const sample = resolve("fixtures/sample/forecast.json");
  if (!existsSync(join(dst, "forecast.json")) && existsSync(sample)) {
    copyFileSync(sample, join(dst, "forecast.json"));
    console.warn("sync-data: no real forecast available; using the SYNTHETIC sample (fixtures/sample/forecast.json)");
  }
}
if (!existsSync(src)) {
  console.warn(`sync-data: ${src} not found; keeping public/data as it is`);
  useSampleIfEmpty();
  process.exit(0);
}
const files = readdirSync(src).filter((f) => /^forecast_.*\.json$/.test(f)).sort((a, b) => {
  // newest deadline, then newest snapshot: forecast_<season>_gw<NN>_<snapshot>.json sorts lexically
  return a < b ? -1 : 1;
});
if (!files.length) {
  console.warn("sync-data: no forecast files found");
  useSampleIfEmpty();
  process.exit(0);
}
const latest = files[files.length - 1];
copyFileSync(join(src, latest), join(dst, "forecast.json"));
console.log(`sync-data: ${latest} -> public/data/forecast.json`);

// stats sheet: newest stats_<season>.json -> public/data/stats.json
const stats = readdirSync(src).filter((f) => /^stats_.*\.json$/.test(f)).sort();
if (stats.length) {
  copyFileSync(join(src, stats[stats.length - 1]), join(dst, "stats.json"));
  console.log(`sync-data: ${stats[stats.length - 1]} -> public/data/stats.json`);
}

// evidence (validation results), the live track record, and top-10k/100k ownership (pipeline/12_fetch_elite_ownership.py)
for (const f of ["evidence.json", "track_record.json", "elite_ownership.json"]) {
  if (existsSync(join(src, f))) {
    copyFileSync(join(src, f), join(dst, f));
    console.log(`sync-data: ${f} -> public/data/${f}`);
  }
}
