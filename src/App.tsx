import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppCtx, derive, fixtureKey, hasFullModel, useStored, withMode, type AppState, type Derived } from "./data";
import { ForecastNotice, InstallCard, loadForecast } from "./pwa";
import type { XpMode } from "./types";
import Overview from "./views/Overview";
import Planner from "./views/Planner";
import Strategies from "./views/Strategies";
import Events from "./views/Events";
import Fixtures from "./views/Fixtures";
import Squad from "./views/Squad";
import Optimiser from "./views/Optimiser";
import Scatter from "./views/Scatter";
import Compare from "./views/Compare";
import Stats from "./views/Stats";
import Paper from "./views/Paper";
import TrackRecord from "./views/TrackRecord";
import PlayerDrawer from "./views/PlayerDrawer";

const NAV: { group: string | null; items: [string, string][] }[] = [
  { group: null, items: [["overview", "Overview"]] },
  { group: "Plan", items: [["planner", "Projections"], ["events", "Player Props"], ["risk", "Transfer Strategies"], ["fixtures", "Fixtures"]] },
  { group: "My team", items: [["squad", "My squad"], ["optimiser", "Squad Optimiser"]] },
  { group: "Explore", items: [["stats", "Stats"], ["scatter", "Haul map"], ["compare", "Compare"]] },
  { group: "Method", items: [["paper", "The paper"], ["record", "Track record"]] },
];
const ROUTES = new Set(NAV.flatMap((g) => g.items.map(([k]) => k)));
// the phone tab bar: the pages used every week; everything else is behind More
const TABS: [string, string, string][] = [
  ["overview", "Overview", "M4 11 12 4l8 7v9h-5v-6H9v6H4z"],
  ["planner", "Projections", "M5 20v-7M12 20V5M19 20v-10"],
  ["squad", "My squad", "M8 4 3 7l2 4 2-1v10h10V10l2 1 2-4-5-3c-1 2-7 2-8 0z"],
  ["fixtures", "Fixtures", "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5"],
];
// old bookmarks: pages that were merged into another
const ALIASES: Record<string, string> = { elite: "risk" };
export type Route = string;

export function go(route: Route) {
  window.location.hash = `#/${route}`;
}

function useRoute(): Route {
  const read = () => {
    const h = window.location.hash.replace(/^#\/?/, "").split("/")[0];
    const r = ALIASES[h] ?? h;
    return ROUTES.has(r) ? r : "overview";
  };
  const [r, setR] = useState(read);
  useEffect(() => {
    const on = () => { setR(read()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return r;
}

export default function App() {
  const [d, setD] = useState<Derived | null>(null);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    loadForecast()
      .then(({ fc, saved: s }) => { setSaved(s); setD(derive(fc)); })
      .catch((e) => setErr(String(e)));
  }, []);
  if (err) return <main><div className="panel">Could not load <code>data/forecast.json</code> ({err}). Run <code>npm run sync-data</code>.</div></main>;
  if (!d) return <main><div className="muted">Loading forecast…</div></main>;
  return <><Loaded d={d} /><ForecastNotice generated={d.fc.generated_utc} saved={saved} /></>;
}

function Countdown({ iso }: { iso: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return <span className="countdown">deadline passed</span>;
  const d = Math.floor(ms / 86_400_000), h = Math.floor((ms % 86_400_000) / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000);
  return <span className="countdown">{d > 0 ? `${d}d ` : ""}{h}h {String(m).padStart(2, "0")}m</span>;
}

/** The open player card. It adds a history entry, so the phone's back button or swipe closes the card, not the page. */
function usePlayerCard() {
  const [open, setOpen] = useState<number | null>(null);
  const pushed = useRef(false);
  useEffect(() => {
    const shut = () => { pushed.current = false; setOpen(null); };   // back, or a link to another page
    window.addEventListener("popstate", shut);
    return () => window.removeEventListener("popstate", shut);
  }, []);
  const show = useCallback((id: number) => {
    if (!pushed.current) { window.history.pushState({ player: id }, ""); pushed.current = true; }
    setOpen(id);
  }, []);
  const close = useCallback(() => { if (pushed.current) window.history.back(); else setOpen(null); }, []);
  return { open, show, close };
}

function Loaded({ d: d0 }: { d: Derived }) {
  const route = useRoute();
  const fullAvailable = hasFullModel(d0.fc);
  const [modeStored, setMode] = useStored<XpMode>("xpmode", "start");
  const mode: XpMode = fullAvailable ? modeStored : "start";
  const d = useMemo(() => withMode(d0, mode), [d0, mode]);
  const first = d.gws[0], last = d.gws[d.gws.length - 1];
  const [rng, setRng] = useStored<[number, number]>(`range:${d.fc.deadline_gw}`, [first, Math.min(last, first + 5)]);
  const [excludedArr, setExcluded] = useStored<string[]>(`excluded:${d.fc.deadline_gw}`, []);
  const [compare, setCompare] = useStored<number[]>("compare", []);
  const [squad, setSquad] = useStored<number[]>("squad", []);
  const [bank, setBank] = useStored<number>("bank", 0);
  const { open, show, close } = usePlayerCard();
  const [menu, setMenu] = useState(false);
  const [theme, setTheme] = useStored<"auto" | "light" | "dark">("theme", "auto");
  useEffect(() => {
    if (theme === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
    // the phone's status bar takes the page colour
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    const paint = () => document.querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", getComputedStyle(document.documentElement).getPropertyValue("--bg").trim());
    paint();
    dark.addEventListener("change", paint);
    return () => dark.removeEventListener("change", paint);
  }, [theme]);
  useEffect(() => setMenu(false), [route]);

  const excluded = useMemo(() => new Set(excludedArr), [excludedArr]);
  const state: AppState = {
    d,
    from: Math.max(first, rng[0]),
    to: Math.min(last, rng[1]),
    setRange: (a, b) => setRng([a, b]),
    excluded,
    toggleFixture: (pid, fx) => {
      const k = fixtureKey(pid, fx);
      setExcluded((old) => (old.includes(k) ? old.filter((x) => x !== k) : [...old, k]));
    },
    openPlayer: show,
    compare,
    toggleCompare: (id) => setCompare((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id].slice(-4))),
    squad: squad.filter((id) => d.byId.has(id)),
    setSquad,
    bank,
    setBank,
    mode,
    setMode,
    fullAvailable,
  };
  const deadline = new Date(d.fc.deadline_utc);
  const narrow = route === "paper";
  return (
    <AppCtx.Provider value={state}>
      <div className="mobile-bar">
        <span className="wordmark">Quantitative <i>FPL</i></span>
        <span className="spacer" />
        <span className="muted" style={{ fontSize: 12 }}>GW{d.fc.deadline_gw} · <Countdown iso={d.fc.deadline_utc} /></span>
      </div>
      {menu && <div className="drawer-bg" onClick={() => setMenu(false)} />}
      <div className="shell">
        <aside className={`side ${menu ? "open" : ""}`}>
          <div>
            <div className="wordmark">Quantitative <i>FPL</i></div>
            <div className="tagline">Forecasting points distributions to personalise your strategy.</div>
          </div>
          <nav className="grid" style={{ gap: 14 }} aria-label="Sections">
            {NAV.map((g) => (
              <div key={g.group ?? "home"} className="nav-group">
                {g.group && <div className="nav-label">{g.group}</div>}
                {g.items.map(([k, label]) => (
                  <button key={k} className={`nav-item ${route === k ? "on" : ""}`} onClick={() => go(k)}>
                    <span>{label}</span>{k === "compare" && compare.length ? <span className="faint">{compare.length}</span> : null}
                  </button>
                ))}
              </div>
            ))}
          </nav>
          <div className="side-foot">
            <InstallCard />
            <div>
              <div className="nav-label" style={{ margin: "0 0 2px" }}>Gameweek {d.fc.deadline_gw} deadline</div>
              <div>{deadline.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
              <div>in <Countdown iso={d.fc.deadline_utc} /></div>
            </div>
            {fullAvailable && (
              <div>
                <div className="nav-label" style={{ margin: "0 0 4px" }}>xP shown</div>
                <div className="seg" title="Which expected points every page shows">
                  <button className={mode === "start" ? "on" : ""} onClick={() => setMode("start")}>If he starts</button>
                  <button className={mode === "full" ? "on" : ""} onClick={() => setMode("full")}>Full model</button>
                </div>
              </div>
            )}
            <div className="faint" style={{ fontSize: 11.5, lineHeight: 1.4 }}>
              {mode === "start"
                ? <>xP = expected FPL points <b>if the player starts</b>.</>
                : <>xP = expected FPL points <b>weighted by the chance he starts or comes on</b>; FPL's injury flags are applied as a rule of thumb.</>}{" "}
              <a href="#/paper" onClick={() => go("paper")}>How it's built</a>
            </div>
            <div className="seg" title="Theme">
              {(["auto", "light", "dark"] as const).map((t) => (
                <button key={t} className={theme === t ? "on" : ""} onClick={() => setTheme(t)}>{t}</button>
              ))}
            </div>
          </div>
        </aside>
        <main className={narrow ? "narrow" : ""}>
          {route === "overview" && <Overview />}
          {route === "planner" && <Planner />}
          {route === "risk" && <Strategies />}
          {route === "events" && <Events />}
          {route === "fixtures" && <Fixtures />}
          {route === "squad" && <Squad />}
          {route === "optimiser" && <Optimiser />}
          {route === "stats" && <Stats />}
          {route === "scatter" && <Scatter />}
          {route === "compare" && <Compare />}
          {route === "paper" && <Paper />}
          {route === "record" && <TrackRecord />}
        </main>
      </div>
      <nav className="tabbar" aria-label="Main pages">
        {TABS.map(([k, label, icon]) => (
          <button key={k} className={route === k && !menu ? "on" : ""} aria-current={route === k ? "page" : undefined}
            onClick={() => { setMenu(false); if (route === k) window.scrollTo({ top: 0, behavior: "smooth" }); else go(k); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>{label}
          </button>
        ))}
        <button className={menu || !TABS.some(([k]) => k === route) ? "on" : ""} aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>More
        </button>
      </nav>
      {open !== null && d.byId.has(open) && <PlayerDrawer id={open} onClose={close} />}
    </AppCtx.Provider>
  );
}
