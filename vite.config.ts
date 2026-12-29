import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { ROUTE_META, SITE, type RouteMeta } from "./src/routes";
import { fmtDate, parsePost, slugFromFile, sortPosts, type Post } from "./src/blogParse";
import { cityOddsResponse } from "./src/cityOdds";
import { liveSummary, type SummaryData } from "./src/staticSummary";
import { OVERVIEW_FILE, overviewForecast } from "./src/overviewData";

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
      return { url: `${SITE}/${file}?v=${v.toString(36)}`, alt: `QuantFPL: the model's gameweek ${gw} captain shortlist and differentials, with expected points and the chance of 10+ points.` };
    } catch { return null; }
  })();
  const CARD_PAGES = new Set(["overview", "planner", "events"]);
  // This week's numbers for the static summaries (src/staticSummary.ts); a missing or unreadable file just leaves them out.
  const readJson = (f: string) => { try { return JSON.parse(readFileSync(`public/data/${f}`, "utf8")); } catch { return null; } };
  const data: SummaryData = { forecast: readJson("forecast.json"), track: readJson("track_record.json"), table: readJson("league_table.json") };
  // Published blog posts (drafts are never built).
  const posts: Post[] = existsSync("content/blog")
    ? sortPosts(readdirSync("content/blog").filter((f) => f.endsWith(".md"))
        .map((f) => parsePost(slugFromFile(f), readFileSync(`content/blog/${f}`, "utf8"))).filter((p) => !p.draft))
    : [];
  const render = (html: string, r: RouteMeta, post?: Post) => {
    const url = SITE + r.path;
    if (post) {
      const img = post.image ? (post.image.startsWith("http") ? post.image : SITE + post.image) : null;
      if (img) {
        html = setMeta(html, "property", "og:image", img);
        html = setMeta(html, "property", "og:image:alt", post.title);
        html = setMeta(html, "name", "twitter:image", img);
      }
      html = setMeta(html, "property", "og:type", "article");
      const ld = JSON.stringify({ "@context": "https://schema.org", "@type": "BlogPosting", headline: post.title,
        description: post.description, datePublished: post.date, url, ...(img ? { image: img } : {}),
        author: { "@type": "Organization", name: "QuantFPL", url: SITE + "/" } }).replace(/</g, "\\u003c");
      html = html.replace("</head>", `  <script type="application/ld+json">${ld}</script>\n  </head>`);
    }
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
    const body = post
      ? `<p>${fmtDate(post.date)}</p>\n        ${post.html}`
      : r.key === "blog"
        ? `<p>${esc(r.summary)}</p>\n        <ul>${posts.map((p) => `<li><a href="/blog/${p.slug}">${esc(p.title)}</a>: ${esc(p.description)}</li>`).join("")}</ul>`
        : `<p>${esc(r.summary)}</p>`;
    const live = post ? "" : liveSummary(r.key, data);
    const latest = !post && r.key === "overview" && posts.length
      ? `\n        <h2>Deep dives</h2>\n        <ul>${posts.slice(0, 3).map((p) => `<li><a href="/blog/${p.slug}">${esc(p.title)}</a></li>`).join("")}</ul>` : "";
    const summary = `<h1>${esc(r.h1)}</h1>\n        ${body}${live ? `\n        ${live}` : ""}${latest}\n        <nav><ul>${links}</ul></nav>`;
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
      const small = data.forecast ? JSON.stringify(overviewForecast(data.forecast)) : null;
      if (small) this.emitFile({ type: "asset", fileName: OVERVIEW_FILE, source: small });
      // start loading it alongside the script on the pages that show it first (LIGHT in src/App.tsx)
      const early = (html: string) => small ? html.replace("</head>", `  <link rel="preload" href="/${OVERVIEW_FILE}" as="fetch" crossorigin="anonymous" />\n  </head>`) : html;
      for (const r of ROUTE_META) {
        const html = r.key === "overview" || r.key === "blog" ? early(render(base, r)) : render(base, r);
        if (r.path === "/") index.source = html;
        else this.emitFile({ type: "asset", fileName: `${r.path.slice(1)}.html`, source: html });
      }
      const blog = ROUTE_META.find((r) => r.key === "blog")!;
      for (const p of posts) {
        const r: RouteMeta = { ...blog, path: `/blog/${p.slug}`, title: `${p.title} · QuantFPL`, description: p.description, h1: p.title, summary: p.description };
        this.emitFile({ type: "asset", fileName: `blog/${p.slug}.html`, source: early(render(base, r, p)) });
      }
      const today = new Date().toISOString().slice(0, 10);
      const urls = [
        ...ROUTE_META.map((r) => `  <url><loc>${SITE}${r.path}</loc><lastmod>${today}</lastmod></url>`),
        ...posts.map((p) => `  <url><loc>${SITE}/blog/${p.slug}</loc><lastmod>${p.date}</lastmod></url>`),
      ].join("\n");
      this.emitFile({ type: "asset", fileName: "sitemap.xml",
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n` });
    },
  };
}

// Drafts must not ship: src/blog.ts imports every content/blog/*.md, so in a build a draft's file becomes "" (skipped).
function dropDrafts(): Plugin {
  return {
    name: "xfpl-drop-drafts",
    apply: "build",
    enforce: "pre",
    load(id) {
      const m = /[\\/]content[\\/]blog[\\/][^\\/]+\.md\?raw$/.exec(id.replace(/\\/g, "/"));
      if (!m) return null;
      const file = id.split("?")[0];
      return /^draft:\s*true\s*$/m.test(readFileSync(file, "utf8").split(/\n---/)[0]) ? 'export default ""' : null;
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

// Local development version of the overview file that pages() writes at build time.
function overviewFile(): Plugin {
  return {
    name: "xfpl-overview-file",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(`/${OVERVIEW_FILE}`, (_req, res) => {
        try {
          const body = JSON.stringify(overviewForecast(JSON.parse(readFileSync("public/data/forecast.json", "utf8"))));
          res.setHeader("Content-Type", "application/json");
          res.end(body);
        } catch { res.statusCode = 404; res.end(); }
      });
    },
  };
}

// Local development version of functions/api/city-relegation.ts (same code).
function cityOdds(): Plugin {
  return {
    name: "xfpl-city-odds",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/api/city-relegation", async (_req, res) => {
        const r = await cityOddsResponse();
        res.statusCode = r.status;
        r.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(await r.text());
      });
    },
  };
}

export default defineConfig({
  plugins: [dropDrafts(), react(), pages(), overviewFile(), cityOdds()],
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
