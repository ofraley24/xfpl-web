// The "How it works" page reads team strengths back from the published expected goals (src/strengths.ts): how closely do they
// reproduce them? From version 4 the next gameweek uses its own odds, so expect a larger gap there.
// Run: node scripts/check-strengths.mjs
import { readFileSync } from "node:fs";
import { build } from "vite";
const out = await build({ configFile: false, logLevel: "error", build: { write: false, lib: { entry: "src/strengths.ts", formats: ["es"] } } });
const m = await import("data:text/javascript;base64," + Buffer.from(out[0].output[0].code).toString("base64"));
const fc = JSON.parse(readFileSync("public/data/forecast.json", "utf8")), S = m.strengths(fc.fixtures);
const err = fc.fixtures.flatMap((f) => [S.level + S.home + S.att.get(f.home) - S.def.get(f.away) - Math.log(f.xg_home), S.level + S.att.get(f.away) - S.def.get(f.home) - Math.log(f.xg_away)]).map(Math.abs);
console.log(`${err.length} team fixtures: mean gap ${(100 * err.reduce((a, b) => a + b, 0) / err.length).toFixed(2)}%, largest ${(100 * Math.max(...err)).toFixed(2)}% of expected goals`);
