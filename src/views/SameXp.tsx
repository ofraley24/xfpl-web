// Two probable starters with almost the same xP but very different distributions: why the full distribution matters.
// Moved from the Overview to the paper (2026-12-19) to keep the Overview short.
import { useMemo } from "react";
import { go } from "../App";
import { fmt, useApp } from "../data";
import { atLeast } from "../prob";
import type { Pmf } from "../types";
import { PlayerName, PmfBars, PosChip, TeamShort } from "../ui";

export default function SameXp() {
  const { d } = useApp();
  const gw = d.fc.deadline_gw;
  const pick = useMemo(() => {
    const one = d.players.map((p) => {
      const fx = p.fixtures.filter((f) => f.gw === gw);
      return fx.length === 1 && fx[0].xi && fx[0].pmf ? { p, xp: fx[0].xp, pm: fx[0].pmf as Pmf, haul: atLeast(fx[0].pmf, 10), blank: 1 - atLeast(fx[0].pmf, 3) } : null;
    }).filter((x): x is NonNullable<typeof x> => !!x && x.xp >= 4);
    let best: [typeof one[0], typeof one[0]] | null = null, gap = 0;
    for (let i = 0; i < one.length; i++) for (let j = i + 1; j < one.length; j++) {
      const a = one[i], b = one[j];
      if (a.p.pos !== b.p.pos || Math.abs(a.xp - b.xp) > 0.1) continue;   // like for like: same position, same xP
      const g = Math.abs(a.haul - b.haul);
      if (g > gap) { gap = g; best = a.haul > b.haul ? [a, b] : [b, a]; }
    }
    return best;
  }, [d, gw]);
  if (!pick) return null;
  const [hi, lo] = pick;
  const card = (x: typeof hi, tag: string) => (
    <div className="panel" style={{ flex: 1, minWidth: 240 }}>
      <div className="row" style={{ justifyContent: "space-between" }}><span><PosChip pos={x.p.pos} /> <PlayerName p={x.p} /> <span className="faint"><TeamShort id={x.p.team} /></span></span>
        <span className="metric-note">{tag}</span></div>
      <div className="row" style={{ gap: 18, margin: "8px 0 4px" }}>
        <span><span className="serif" style={{ fontSize: 26, fontWeight: 600 }}>{fmt(x.xp, 1)}</span> <span className="muted">xP</span></span>
        <span><b>{(100 * x.haul).toFixed(0)}%</b> <span className="muted">chance of 10+</span></span>
        <span><b>{(100 * x.blank).toFixed(0)}%</b> <span className="muted">blank risk</span></span>
      </div>
      <PmfBars pmf={x.pm} width={300} height={56} maxPts={20} />
    </div>
  );
  return (
    <figure style={{ margin: "18px 0" }}>
      <div className="row" style={{ alignItems: "stretch", gap: 16 }}>{card(hi, "more upside")}{card(lo, "steadier")}</div>
      <figcaption><b>Same xP, different stories.</b> Two {({ GKP: "goalkeepers", DEF: "defenders", MID: "midfielders", FWD: "forwards" } as const)[hi.p.pos]} with
        the same expected points in gameweek {gw} but very different distributions: one a boom-or-bust bet, the other a steady
        earner. Expected points are only the average; which one suits you depends on your rank.{" "}
        <a href="#" onClick={(e) => { e.preventDefault(); go("squad"); }}>Plan with distributions in My squad →</a></figcaption>
    </figure>
  );
}
