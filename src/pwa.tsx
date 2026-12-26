// The installable app: service worker registration, the install card, and the "saved copy" / "new forecast" notice.
import { useEffect, useState } from "react";
import type { Forecast } from "./types";

interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

const FORECAST_URL = "./data/forecast.json";
export const isInstalled = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
// iPadOS reports itself as a Mac, but a Mac has no touch points
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);

// Chrome fires this once, possibly before React mounts, so it is caught here and kept
let installEvent: InstallEvent | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());

export function startPwa() {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e as InstallEvent; changed(); });
  window.addEventListener("appinstalled", () => { installEvent = null; changed(); });
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((e) => console.warn("service worker not registered", e));
    if (isInstalled()) navigator.serviceWorker.ready.then((r) => r.active?.postMessage("save-all-data"));
  });
}

/** The forecast, and whether it is the copy saved on this device rather than a fresh download. */
export async function loadForecast(): Promise<{ fc: Forecast; saved: boolean }> {
  const r = await fetch(FORECAST_URL);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { fc: await r.json() as Forecast, saved: r.headers.has("x-offline-copy") };
}

/** "Get the app": Chrome's own prompt where there is one, the Share-menu steps on iPhone and iPad, otherwise nothing. */
export function InstallCard() {
  const [, redraw] = useState(0);
  const [steps, setSteps] = useState(false);
  useEffect(() => {
    const f = () => redraw((n) => n + 1);
    listeners.add(f);
    return () => { listeners.delete(f); };
  }, []);
  if (isInstalled() || (!installEvent && !isIos())) return null;
  const install = async () => {
    if (!installEvent) { setSteps((s) => !s); return; }
    const ev = installEvent;
    installEvent = null;   // a prompt can be shown only once
    await ev.prompt();
    changed();
  };
  return (
    <div>
      <button className="btn primary install" onClick={install}>Get the app</button>
      {steps && <p className="install-steps">Tap <b>Share</b> in your browser, then <b>Add to Home Screen</b>. The app keeps its own
        settings, so import your team again there.</p>}
    </div>
  );
}

/** An installed app can stay open for days: on return, look for a newer forecast and offer it (never swap it mid-use). */
export function ForecastNotice({ generated, saved }: { generated: string; saved: boolean }) {
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    let last = Date.now(), busy = false;
    const check = async () => {
      if (busy) return;
      busy = true;
      try {
        const { fc, saved: old } = await loadForecast();
        last = Date.now();
        // coming back online after an offline start: reload even for the same forecast, so other pages' data is live too
        if (!old && (saved || fc.generated_utc !== generated)) setFresh(true);
      } catch { /* still offline: try again next time */ } finally { busy = false; }
    };
    const onShow = () => { if (document.visibilityState === "visible" && (saved || Date.now() - last > 15 * 60_000)) check(); };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("online", check);
    return () => { document.removeEventListener("visibilitychange", onShow); window.removeEventListener("online", check); };
  }, [generated, saved]);
  if (fresh) return (
    <div className="notice" role="status">{saved ? "Back online." : "A new forecast is ready."}
      <button className="btn small primary" onClick={() => window.location.reload()}>Refresh</button></div>
  );
  if (saved) return (
    <div className="notice" role="status">Offline: showing the forecast from {new Date(generated).toLocaleString(undefined,
      { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
  );
  return null;
}
