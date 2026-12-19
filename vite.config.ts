import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { existsSync, readFileSync } from "node:fs";
import { ROUTE_META, SITE, type RouteMeta } from "./src/routes";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// One static HTML file per page (<slug>.html, which Cloudflare Pages serves at /<slug>), each with its own title,
// description, canonical URL and a static summary with links to every page, so search engines see real pages before
// any JavaScript runs. Also writes sitemap.xml. React replaces the summary on load.
function pages(): Plugin {
  const setMeta = (html: string, attr: string, key: string, value: string) => {
    const re = new RegExp(`(<meta ${attr}="${key}" content=")[^"]*(")`);
    if (!re.test(html)) throw new Error(`pages(): index.html has no <meta ${attr}="${key}">`);
    return html.replace(re, `$1${esc(value)}$2`);
  };
  // This week's share card (scripts/share-card.mjs -> public/share/gw<NN>.png) is the preview image of the pages people
  // share before a deadline; without it, every page keeps the static og.png. A new file name each gameweek, so sites
  // that cache previews by image URL pick up the new card; a content hash in the query does the same when the card's
  // design changes mid-gameweek.
  const card = (() => {
    try {
      const gw = JSON.parse(readFileSync("public/data/forecast.json", "utf8")).deadline_gw;
      const file = `share/gw${String(gw).padStart(2, "0")}.png`;
      if (!existsSync(`public/${file}`)) return null;
      let v = 2166136261;                                   // FNV-1a over the PNG's bytes
      for (const b of readFileSync(`public/${file}`)) v = Math.imul(v ^ b, 16777619) >>> 0;
      return { url: `${SITE}/${file}?v=${v.toString(36)}`, alt: `Quantitative FPL: the model's gameweek ${gw} captain shortlist and differentials, with expected points and the chance of 10+ points.` };
    } catch { return null; }
  })();
  const CARD_PAGES = new Set(["overview", "planner", "events"]);
  const render = (html: string, r: RouteMeta) => {
    const url = SITE + r.path;
    if (card && CARD_PAGES.has(r.key)) {
      html = setMeta(html, "property", "og:image", card.url);
      html = setMeta(html, "property", "og:image:alt", card.alt);
      html = setMeta(html, "name", "twitter:image", card.url);
    }
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(r.title)}</title>`);
    html = html.replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`);
    html = setMeta(html, "name", "description", r.description);
    html = setMeta(html, "property", "og:url", url);
    html = setMeta(html, "property", "og:title", r.title);
    html = setMeta(html, "property", "og:description", r.description);
    html = setMeta(html, "name", "twitter:title", r.title);
    html = setMeta(html, "name", "twitter:description", r.description);
    const links = ROUTE_META.map((o) => `<li><a href="${o.path}">${esc(o.h1)}</a></li>`).join("");
    const summary = `<h1>${esc(r.h1)}</h1>\n        <p>${esc(r.summary)}</p>\n        <nav><ul>${links}</ul></nav>`;
    const re = /<!--static-start-->[\s\S]*<!--static-end-->/;
    if (!re.test(html)) throw new Error("pages(): index.html has no <!--static-start--> ... <!--static-end--> block");
    return html.replace(re, `<!--static-start-->\n        ${summary}\n        <!--static-end-->`);
  };
  return {
    name: "xfpl-pages",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const index = bundle["index.html"];
      if (!index || index.type !== "asset") throw new Error("pages(): no index.html in the bundle");
      const base = String(index.source);
      for (const r of ROUTE_META) {
        const html = render(base, r);
        if (r.path === "/") index.source = html;
        else this.emitFile({ type: "asset", fileName: `${r.path.slice(1)}.html`, source: html });
      }
      const today = new Date().toISOString().slice(0, 10);
      const urls = ROUTE_META.map((r) => `  <url><loc>${SITE}${r.path}</loc><lastmod>${today}</lastmod></url>`).join("\n");
      this.emitFile({ type: "asset", fileName: "sitemap.xml",
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n` });
    },
  };
}

// Local development mirror of functions/api/fpl/[[path]].ts: the same read-only allow-list of public team endpoints.
const ALLOWED = [
  /^\/api\/fpl\/entry\/\d{1,10}\/$/,
  /^\/api\/fpl\/entry\/\d{1,10}\/history\/$/,
  /^\/api\/fpl\/entry\/\d{1,10}\/transfers\/$/,
  /^\/api\/fpl\/entry\/\d{1,10}\/event\/\d{1,2}\/picks\/$/,
  /^\/api\/fpl\/event\/\d{1,2}\/live\/$/,
  /^\/api\/fpl\/fixtures\/$/,
  /^\/api\/fpl\/leagues-classic\/\d{1,10}\/standings\/$/,
];

export default defineConfig({
  plugins: [react(), pages()],
  base: "/",   // absolute asset URLs: pages live at /<slug> paths
  server: {
    proxy: {
      "/api/fpl": {
        target: "https://fantasy.premierleague.com",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/fpl/, "/api"),
        // returning false makes Vite answer 404 instead of proxying
        bypass: (req) => {
          const url = (req.url ?? "").split("?")[0];
          return req.method !== "GET" || !ALLOWED.some((re) => re.test(url)) ? false : undefined;
        },
      },
    },
  },
});
