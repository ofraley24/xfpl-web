// Service worker: makes the site installable and usable offline. vite.config.ts fills in the build id and the file
// list and writes it to dist/sw.js, so a new site build gives a new worker; a data-only refresh leaves it unchanged.
//   app shell (index.html, JS, CSS, main fonts): saved at install, served from the matching build when offline
//   data/*.json: network first, the last saved copy if the network fails or is slow (marked with x-offline-copy)
//   /api/fpl/*: never touched, so a team import is always live
const BUILD = "__BUILD__";
const SHELL = __SHELL__;
const SHELL_CACHE = `xfpl-shell-${BUILD}`;
const DATA_CACHE = "xfpl-data-v1";
const FIRST_DATA = ["data/forecast.json", "data/elite_ownership.json"];
const ALL_DATA = [...FIRST_DATA, "data/stats.json", "data/evidence.json", "data/track_record.json"];
const at = (path) => new URL(path, self.registration.scope).href;

// Cloudflare Pages answers a missing path with index.html and status 200, so the type is checked before saving.
const isJson = (res) => res.ok && (res.headers.get("content-type") ?? "").includes("json");
const isAsset = (res) => res.ok && !(res.headers.get("content-type") ?? "").includes("text/html");

async function saveData(paths) {
  const cache = await caches.open(DATA_CACHE);
  await Promise.allSettled(paths.map(async (p) => {
    if (await cache.match(at(p))) return;
    const res = await fetch(at(p));
    if (isJson(res)) await cache.put(at(p), res);
  }));
}

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(SHELL.map((p) => new Request(at(p), { cache: "no-cache" })));
    await saveData(FIRST_DATA);
    await self.skipWaiting(); // safe: the bundle is one file, so an open page never needs an older chunk
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("xfpl-shell-") && k !== SHELL_CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

// the installed app asks for every data file, so all pages work offline (site visitors are not made to download them)
self.addEventListener("message", (e) => { if (e.data === "save-all-data") e.waitUntil(saveData(ALL_DATA)); });

const after = (ms) => new Promise((_, no) => setTimeout(() => no(new Error("slow network")), ms));

async function page(req) {
  try {
    return await Promise.race([fetch(req), after(4000)]);
  } catch {
    return (await caches.match(at("./"), { cacheName: SHELL_CACHE })) ?? fetch(req);
  }
}

async function asset(req) {
  const cache = await caches.open(SHELL_CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (isAsset(res)) await cache.put(req, res.clone());
  return res;
}

function data(e) {
  const live = fetch(e.request).then(async (res) => {
    if (isJson(res)) await (await caches.open(DATA_CACHE)).put(e.request.url, res.clone());
    return res;
  });
  e.waitUntil(live.catch(() => {})); // a slow download still finishes and is saved for next time
  return (async () => {
    const saved = await caches.match(e.request.url, { cacheName: DATA_CACHE });
    if (!saved) return live;
    try {
      const res = await Promise.race([live, after(6000)]);
      if (res.ok) return res;
    } catch { /* fall through to the saved copy */ }
    const headers = new Headers(saved.headers);
    headers.set("x-offline-copy", "1");
    return new Response(saved.body, { status: 200, headers });
  })();
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || !url.href.startsWith(self.registration.scope)) return;
  const path = url.href.slice(self.registration.scope.length).split(/[?#]/)[0];
  if (path.startsWith("api/")) return;
  if (e.request.mode === "navigate") e.respondWith(page(e.request));
  else if (path.startsWith("data/")) e.respondWith(data(e));
  else if (path.startsWith("assets/") || path.startsWith("icons/")) e.respondWith(asset(e.request));
});
