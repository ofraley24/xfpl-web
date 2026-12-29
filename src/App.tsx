import { useEffect, useMemo, useState } from "react";
import { Social } from "./follow";
import { AppCtx, derive, fixtureKey, hasFullModel, useStored, withMode, type AppState, type Derived, type EarlyOffer } from "./data";
import type { XpMode } from "./types";
import type { EarlyNote, Forecast } from "./types";
import { EarlyBar } from "./early";
import { OVERVIEW_FILE } from "./overviewData";
import Overview from "./views/Overview";
import Planner from "./views/Planner";
import Events from "./views/Events";
import Fixtures from "./views/Fixtures";
import Squad from "./views/Squad";
import Compare from "./views/Compare";
import Stats from "./views/Stats";
import HowItWorks from "./views/HowItWorks";
import Testing from "./views/Testing";
import TrackRecord from "./views/TrackRecord";
import Table from "./views/Table";
import Blog from "./views/Blog";
import PlayerDrawer from "./views/PlayerDrawer";

import { BY_KEY, movedTo, pathOf, routeFromOldHash, routeFromPath, type RouteKey } from "./routes";

// The menu. An entry with several pages shows them as tabs; each keeps its own URL.
// `also`: pages the entry covers that it does not list as tabs (the chip page is one of My squad's own tabs).
const NAV: { label: string; pages: [RouteKey, string][]; also?: RouteKey[] }[] = [
  { label: "Overview", pages: [["overview", ""]] },
  { label: "My squad", pages: [["squad", ""]], also: ["chips"] },
  { label: "Projections", pages: [["planner", "Points"], ["events", "Props"], ["compare", "Compare"]] },
  { label: "Fixtures", pages: [["fixtures", "Difficulty"], ["table", "Predicted table"]] },
  { label: "Stats", pages: [["stats", ""]] },
  { label: "The model", pages: [["paper", "How it works"], ["testing", "Testing"], ["record", "Track record"]] },
  { label: "Deep dives", pages: [["blog", ""]] },
];
export type Route = RouteKey;
// the pages that need only the small overview file (src/overviewData.ts) to show: it loads first there, and the full forecast after it
const LIGHT = new Set<Route>(["overview", "blog"]);
// the pages the early forecast can be switched on for; every other page always shows the published one
const PLANNING = new Set<Route>(["planner", "events", "fixtures", "squad", "chips", "compare"]);

const NAV_EVENT = "xfpl:navigate";

// Client-side navigation to a page's own URL (each page is a real, indexable path).
export function go(route: Route, hash = "") {
  const url = pathOf(route) + hash;
  if (window.location.pathname + window.location.hash !== url) window.history.pushState(null, "", url);
  window.dispatchEvent(new Event(NAV_EVENT));
}

// Client-side navigation to any path inside the app (a blog post, say).
export function goPath(path: string) {
  if (window.location.pathname + window.location.hash !== path) window.history.pushState(null, "", path);
  window.dispatchEvent(new Event(NAV_EVENT));
}
export const onNavigate = (fn: () => void) => {
  const evs = ["popstate", NAV_EVENT];
  evs.forEach((t) => window.addEventListener(t, fn));
  return () => evs.forEach((t) => window.removeEventListener(t, fn));
};

// Props for an in-app link: a real href (crawlable, opens in a new tab) that navigates without a reload on a plain click.
export const linkTo = (route: Route) => linkToPath(pathOf(route));
export function linkToPath(path: string) {
  return {
    href: path,
    onClick: (e: { preventDefault(): void; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; button: number }) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      goPath(path);
    },
  };
}

function useRoute(): Route {
  // Old #/<page>[/<section>] links move to the page's path (a section becomes #<section>).
  const fromOldHash = () => {
    const old = routeFromOldHash(window.location.hash);
    if (old) window.history.replaceState(null, "", pathOf(old.key) + (old.sub ? `#${old.sub}` : ""));
    const now = movedTo(routeFromPath(window.location.pathname), window.location.hash.slice(1));
    if (now) window.history.replaceState(null, "", pathOf(now) + (now === "chips" ? "" : window.location.hash));
    return !!old || !!now;
  };
  const [r, setR] = useState<Route>(() => { fromOldHash(); return routeFromPath(window.location.pathname); });
  useEffect(() => {
    const on = (e: Event) => {
      const moved = e.type === "hashchange" && fromOldHash();
      setR(routeFromPath(window.location.pathname));
      if (e.type === NAV_EVENT || moved) window.scrollTo(0, 0);
    };
    const evs = ["popstate", "hashchange", NAV_EVENT];
    evs.forEach((t) => window.addEventListener(t, on));
    return () => evs.forEach((t) => window.removeEventListener(t, on));
  }, []);
  useEffect(() => {
    if (r === "blog") return;   // the Blog view sets each post's own title
    const m = BY_KEY.get(r)!;
    document.title = m.title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", m.description);
  }, [r]);
  return r;
}

export default function App() {
  const [d, setD] = useState<Derived | null>(null);
  const [small, setSmall] = useState<Derived | null>(null);   // the overview file, until the full forecast is here
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<EarlyNote | null>(null);
  const [wantGw, setWantGw] = useStored<number>("early", 0);   // the gameweek whose early forecast was chosen: the choice ends with it
  const [earlyD, setEarlyD] = useState<Derived | null>(null);
  const [earlyErr, setEarlyErr] = useState(false);
  const route = useRoute();
  const want = !!note && wantGw === note.deadline_gw;
  useEffect(() => {
    const read = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))).then((fc: Forecast) => derive(fc));
    const full = () => read("/data/forecast.json").then(setD).catch((e) => setErr(String(e)));
    if (LIGHT.has(route)) read(`/${OVERVIEW_FILE}`).then(setSmall).catch(() => { /* the full forecast does as well */ }).finally(full);
    else full();
    fetch("/data/early.json").then((r) => (r.ok ? r.json() : null)).then(setNote).catch(() => { /* none on offer */ });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // the early forecast is loaded the first time it is asked for
  useEffect(() => {
    if (!note || !want || earlyD) return;
    let stop = false;
    setEarlyErr(false);
    fetch("/data/early_forecast.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((fc: Forecast) => { if (!stop) setEarlyD(derive(fc)); })
      .catch(() => { if (!stop) { setEarlyErr(true); setWantGw(0); } });
    return () => { stop = true; };
  }, [note, want, earlyD, setWantGw]);
  if (err && !(small && LIGHT.has(route))) return <main><div className="panel">Could not load <code>data/forecast.json</code> ({err}). Run <code>npm run sync-data</code>.</div></main>;
  const now = d ?? small;
  if (!now) return <main><div className="muted">Loading forecast…</div></main>;
  const on = want && !!earlyD && PLANNING.has(route);
  const early: EarlyOffer | null = note && { note, on: want && !!earlyD, busy: want && !earlyD, err: earlyErr, set: (x) => setWantGw(x ? note.deadline_gw : 0) };
  return <Loaded key={on ? "early" : "live"} d={on ? earlyD! : now} official={now} partial={!d} early={early} route={route} />;
}

function Countdown({ iso }: { iso: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return <span className="countdown">deadline passed</span>;
  const d = Math.floor(ms / 86_400_000), h = Math.floor((ms % 86_400_000) / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000);
  return <span className="countdown">{d > 0 ? `${d}d ` : ""}{h}h {String(m).padStart(2, "0")}m</span>;
}

/** `partial`: only the overview file is here yet. */
function Loaded({ d: d0, official: o0, partial, early, route }: { d: Derived; official: Derived; partial: boolean; early: EarlyOffer | null; route: Route }) {
  const fullAvailable = hasFullModel(d0.fc);
  const [modeStored, setMode] = useStored<XpMode>("xpmode2", "full"); // new key: earlier visits stored the old "start" default
  const mode: XpMode = fullAvailable ? modeStored : "start";
  const d = useMemo(() => withMode(d0, mode), [d0, mode]);
  const official = useMemo(() => (o0 === d0 ? d : withMode(o0, mode)), [o0, d0, d, mode]);
  const first = d.gws[0], last = d.gws[d.gws.length - 1];
  const [rng, setRng] = useStored<[number, number]>(`range:${d.fc.deadline_gw}`, [first, Math.min(last, first + 5)]);
  const [excludedArr, setExcluded] = useStored<string[]>(`excluded:${d.fc.deadline_gw}`, []);
  const [compare, setCompare] = useStored<number[]>("compare", []);
  const [squad, setSquad] = useStored<number[]>("squad", []);
  const [bank, setBank] = useStored<number>("bank", 0);
  const [open, setOpen] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  const [theme, setTheme] = useStored<"auto" | "light" | "dark">("theme", "auto");
  useEffect(() => {
    if (theme === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);
  useEffect(() => setMenu(false), [route]);

  const excluded = useMemo(() => new Set(excludedArr), [excludedArr]);
  const state: AppState = {
    d,
    official,
    published: o0,
    early,
    from: Math.max(first, rng[0]),
    to: Math.min(last, rng[1]),
    setRange: (a, b) => setRng([a, b]),
    excluded,
    toggleFixture: (pid, fx) => {
      const k = fixtureKey(pid, fx);
      setExcluded((old) => (old.includes(k) ? old.filter((x) => x !== k) : [...old, k]));
    },
    openPlayer: setOpen,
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
  const section = NAV.find((s) => s.pages.length > 1 && s.pages.some(([k]) => k === route));
  return (
    <AppCtx.Provider value={state}>
      <div className="mobile-bar">
        <button className="btn small" onClick={() => setMenu(true)} aria-label="Open menu">☰</button>
        <span className="wordmark">Quant<i>FPL</i></span>
        <span className="spacer" />
        <span className="muted" style={{ fontSize: 12 }}>GW{d.fc.deadline_gw} · <Countdown iso={d.fc.deadline_utc} /></span>
      </div>
      {menu && <div className="drawer-bg" onClick={() => setMenu(false)} />}
      <div className="shell">
        <aside className={`side ${menu ? "open" : ""}`}>
          <div>
            <div className="wordmark">Quant<i>FPL</i></div>
            <div className="tagline">Forecasting points distributions to personalise your strategy.</div>
          </div>
          <nav className="nav-group" aria-label="Sections">
            {NAV.map((s) => {
              const on = s.pages.some(([k]) => k === route) || !!s.also?.includes(route);
              return <a key={s.label} className={`nav-item ${on ? "on" : ""}`} aria-current={on ? "page" : undefined} {...linkTo(s.pages[0][0])}>{s.label}</a>;
            })}
          </nav>
          <div className="side-foot">
            <div>
              <div className="nav-label" style={{ margin: "0 0 2px" }}>Gameweek {d.fc.deadline_gw} deadline</div>
              <div>{deadline.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
              <div>{deadline.getTime() > Date.now() && "in "}<Countdown iso={d.fc.deadline_utc} /></div>
            </div>
            {fullAvailable && (
              <div>
                <div className="nav-label" style={{ margin: "0 0 4px" }}>xP shown</div>
                <div className="seg">
                  <button className={mode === "start" ? "on" : ""} onClick={() => setMode("start")} title="Expected FPL points if the player starts">If he starts</button>
                  <button className={mode === "full" ? "on" : ""} onClick={() => setMode("full")} title="Expected FPL points weighted by the chance he starts or comes on, including FPL's injury flags">Full model</button>
                </div>
              </div>
            )}
            <div className="seg" title="Theme">
              {(["auto", "light", "dark"] as const).map((t) => (
                <button key={t} className={theme === t ? "on" : ""} onClick={() => setTheme(t)}>{t}</button>
              ))}
            </div>
            <Social />
          </div>
        </aside>
        <main className={route === "blog" ? "narrow" : ""}>
          {early && (route === "overview" || PLANNING.has(route)) && <EarlyBar planning={route !== "overview"} />}
          {section && <>
            <h2 className="section-title">{section.label}</h2>
            <nav className="tabs section-tabs" aria-label={section.label}>
              {section.pages.map(([k, label]) => (
                <a key={k} className={route === k ? "on" : ""} aria-current={route === k ? "page" : undefined} {...linkTo(k)}>
                  {label}{k === "compare" && compare.length ? <span className="faint"> {compare.length}</span> : null}</a>
              ))}
            </nav>
          </>}
          {partial && !LIGHT.has(route) ? <div className="muted">Loading forecast…</div> : <>
          {route === "overview" && <Overview />}
          {route === "planner" && <Planner />}
          {route === "events" && <Events />}
          {route === "fixtures" && <Fixtures />}
          {(route === "squad" || route === "chips") && <Squad chips={route === "chips"} />}
          {route === "stats" && <Stats />}
          {route === "compare" && <Compare />}
          {route === "table" && <Table />}
          {route === "paper" && <HowItWorks />}
          {route === "testing" && <Testing />}
          {route === "record" && <TrackRecord />}
          {route === "blog" && <Blog />}
          </>}
        </main>
      </div>
      {open !== null && partial && <><div className="drawer-bg" onClick={() => setOpen(null)} /><aside className="drawer muted" role="status">Loading {d.byId.get(open)?.name}…</aside></>}
      {open !== null && !partial && d.byId.has(open) && <PlayerDrawer id={open} onClose={() => setOpen(null)} />}
    </AppCtx.Provider>
  );
}
