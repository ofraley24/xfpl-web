// Bias by probability: actual / expected, in bins of the forecast chance, ours beside the betting odds.
import { useWidth } from "./StatsCharts";

export interface BiasBin { lo: number; hi: number; n: number; p: number; ratio: number; ci: [number, number] }
export interface BiasSet { model: BiasBin[]; odds: BiasBin[] }

export default function BiasPlot({ set, what }: { set: BiasSet; what: string }) {
  const [ref, W] = useWidth();
  const H = W < 560 ? 250 : 300, M = { l: 38, r: 14, t: 12, b: 42 }, all = [...set.model, ...set.odds];
  const lo = Math.max(0, Math.floor(Math.min(...all.map((b) => b.ci[0])) * 4) / 4), hi = Math.min(2, Math.ceil(Math.max(...all.map((b) => b.ci[1])) * 4) / 4);
  const pmax = Math.max(...all.map((b) => b.p)) * 1.06;
  // square-root scale: most players have a small chance, and the small bins would sit on top of each other
  const sx = (p: number) => M.l + 6 + Math.sqrt(p / pmax) * (W - M.l - M.r - 6), sy = (v: number) => H - M.b - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (H - M.t - M.b);
  const yt = Array.from({ length: Math.round((hi - lo) / 0.25) + 1 }, (_, i) => lo + i * 0.25), xt = [0.01, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5].filter((p) => p < pmax);
  const pc = (v: number) => `${+(100 * v).toFixed(1)}%`;
  return (
    <div ref={ref}>
      <div className="legend" style={{ fontSize: 13 }}><span><i className="dotkey" style={{ background: "var(--accent)" }} />Our model</span><span><i className="dotkey" style={{ background: "var(--series-1)" }} />Betting odds</span></div>
      <svg width={W} height={H} role="img" aria-label={`Actual divided by expected, by chance of ${what}: our model and the betting odds`} style={{ display: "block" }}>
        {yt.map((v) => <g key={v}><line x1={M.l} x2={W - M.r} y1={sy(v)} y2={sy(v)} stroke={v === 1 ? "var(--text)" : "var(--line)"} strokeDasharray={v === 1 ? "5 4" : undefined} /><text x={M.l - 6} y={sy(v) + 4} textAnchor="end">{v.toFixed(2)}</text></g>)}
        {xt.map((p) => <text key={p} x={sx(p)} y={H - 24} textAnchor="middle">{pc(p)}</text>)}
        <text x={(M.l + W - M.r) / 2} y={H - 6} textAnchor="middle">forecast chance of {what}</text>
        {(["odds", "model"] as const).map((k) => {
          const c = k === "model" ? "var(--accent)" : "var(--series-1)", dx = k === "model" ? -4 : 4;
          return (
            <g key={k}>
              <polyline points={set[k].map((b) => `${sx(b.p) + dx},${sy(b.ratio)}`).join(" ")} fill="none" stroke={c} strokeWidth={1.6} opacity={0.55} />
              {set[k].map((b) => (
                <g key={b.lo}><title>{`${k === "model" ? "Our model" : "Betting odds"}, ${pc(b.lo)} to ${pc(b.hi)}: actual / expected ${b.ratio.toFixed(2)} (95% ${b.ci[0].toFixed(2)} to ${b.ci[1].toFixed(2)}), ${b.n.toLocaleString("en-GB")} starts`}</title>
                  <line x1={sx(b.p) + dx} x2={sx(b.p) + dx} y1={sy(b.ci[0])} y2={sy(b.ci[1])} stroke={c} strokeWidth={2} opacity={0.5} />
                  <circle cx={sx(b.p) + dx} cy={sy(b.ratio)} r={12} fill="transparent" /><circle cx={sx(b.p) + dx} cy={sy(b.ratio)} r={4.5} fill={c} /></g>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
