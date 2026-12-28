// Which model made which gameweek's forecast in 2026-27. Follows xFPL/pipeline/live_model.txt: change both together.
// Version 2 here is v4 in xFPL (docs/MODEL_V4.md there); its first draft after each gameweek carries the tag v2, the later runs v4.
export const VERSIONS = [
  { v: 1, from: 1, gws: "to GW17", what: "Ratings from xG and goals, player shares, 1,000 simulations per fixture." },
  { v: 2, from: 18, gws: "from GW18", what: "Adds betting odds to the team ratings, a new model of who plays (cup and European line-ups, learned injury flags), separate modelling of substitutes, and a final run hours before the deadline." },
];
export const versionOf = (gw: number) => [...VERSIONS].reverse().find((x) => gw >= x.from)!.v;
