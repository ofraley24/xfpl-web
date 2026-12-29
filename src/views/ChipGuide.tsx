// The part of the chip page that needs no imported team: the best captains for a Triple Captain by gameweek, and what each chip does.
import { useMemo } from "react";
import { CHIP_GUIDE, CHIP_RULES } from "../chipGuide";
import { fixturesIn, fmt, gwXp, useApp } from "../data";
import { fit } from "../squad";

export default function ChipGuide({ open }: { open: number[] }) {
  const { d, excluded, openPlayer } = useApp();
  const rows = useMemo(() => open.map((gw) => ({
    gw,
    top: d.players.filter((p) => fit(p) && fixturesIn(p, gw, gw, excluded).some((f) => f.xi))
      .map((p) => ({ p, xp: gwXp(p, gw, excluded), opp: fixturesIn(p, gw, gw, excluded).map((f) => `${d.teams.get(f.opp)?.short} (${f.home ? "H" : "A"})`).join(", ") }))
      .sort((a, b) => b.xp - a.xp).slice(0, 2),
  })), [d, open, excluded]);
  return (
    <>
      <div className="panel" style={{ maxWidth: 760 }}>
        <h3>Best Triple Captain picks by gameweek</h3>
        <div className="tablewrap">
          <table className="t">
            <thead><tr><th>GW</th><th>Best pick</th><th>Next best</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.gw}>
                <td>GW{r.gw}</td>
                {r.top.map((t) => (
                  <td key={t.p.id}><button className="linklike" onClick={() => openPlayer(t.p.id)}>{t.p.name}</button> <span className="faint chipcap">{t.opp} </span><b className="num">+{fmt(t.xp)}</b></td>
                ))}
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p className="faint" style={{ fontSize: 12.5, margin: "8px 0 0" }}>The expected points a Triple Captain adds, among every fit, probable starter.</p>
      </div>
      <div className="panel" style={{ maxWidth: 760 }}>
        <h3>When to use each chip</h3>
        <p>{CHIP_RULES}</p>
        <dl className="chip-guide">{CHIP_GUIDE.map((c) => <div key={c.name}><dt>{c.name}</dt><dd>{c.text}</dd></div>)}</dl>
      </div>
    </>
  );
}
