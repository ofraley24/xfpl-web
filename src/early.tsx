// The early forecast: the next gameweeks, forecast while the current one is still being played (xFPL docs/EARLY_FORECAST.md).
// It never mixes with the published forecast: a page shows one or the other, and says which.
import { go } from "./App";
import { useApp } from "./data";

export function EarlyBar({ planning }: { planning: boolean }) {
  const { early, official } = useApp();
  if (!early) return null;
  const { note: n, on, busy, err, set } = early;
  const gw = n.deadline_gw, now = official.fc.deadline_gw;
  const made = new Date(n.generated_utc).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
  if (!planning) return (
    <p className="note" style={{ margin: "0 0 18px" }}>
      Planning ahead? An early GW{gw} forecast is ready.{" "}
      <button className="btn small" onClick={() => { set(true); go("planner"); }}>See early GW{gw}</button>
    </p>
  );
  return (
    <div className="panel" style={{ marginBottom: 18 }}>
      <div className="row" style={{ gap: 10 }}>
        <span className="muted">Forecast</span>
        <div className="seg">
          <button className={!on && !busy ? "on" : ""} aria-pressed={!on} onClick={() => set(false)}>GW{now}</button>
          <button className={on || busy ? "on" : ""} aria-pressed={on} onClick={() => set(true)}>{busy ? "Loading…" : `GW${gw} early`}</button>
        </div>
        {err && <span style={{ color: "var(--bad)" }}>Could not load the early forecast.</span>}
      </div>
      <p className="faint" style={{ fontSize: 12.5, margin: "6px 0 0" }}>
        {on
          ? <>Made {made}, after {n.played} of {n.matches} GW{n.gw} matches{n.no_detail ? ` (shot data still missing for ${n.no_detail})` : ""}. Injuries,
            line-ups and results since can change it. The full GW{gw} forecast replaces it once GW{n.gw} is over.</>
          : <>GW{now} is under way. The early GW{gw} forecast uses the {n.played} of {n.matches} matches played so far.</>}
      </p>
    </div>
  );
}
