// Which model made which gameweek's forecast in 2026-27. Follows xFPL/pipeline/live_model.txt: change both together.
export const VERSIONS = [
  { v: 1, from: 1, gws: "to GW17", what: "Ratings from xG and goals, player shares, 1,000 simulations per fixture." },
  { v: 2, from: 18, gws: "GW18–19", what: "Adds past betting odds to the team ratings, a stronger model of who plays, and separate modelling of substitutes." },
  { v: 4, from: 20, gws: "from GW20", what: "Adds the coming match's odds, cup and European line-ups, learned injury flags, and a final run hours before the deadline." },
];
export const versionOf = (gw: number) => [...VERSIONS].reverse().find((x) => gw >= x.from)!.v;
