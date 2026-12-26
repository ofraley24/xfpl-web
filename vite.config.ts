import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// Local development mirror of functions/api/fpl/[[path]].ts: the same read-only allow-list of public team endpoints.
const ALLOWED = [
  /^\/api\/fpl\/entry\/\d{1,10}\/$/,
  /^\/api\/fpl\/entry\/\d{1,10}\/history\/$/,
  /^\/api\/fpl\/entry\/\d{1,10}\/transfers\/$/,
  /^\/api\/fpl\/entry\/\d{1,10}\/event\/\d{1,2}\/picks\/$/,
];

// Writes dist/sw.js from pwa/sw.js with this build's file list. Only the Latin text fonts are saved up front; other
// alphabets and the maths fonts are saved when a page first uses them.
const serviceWorker = (): Plugin => ({
  name: "service-worker",
  apply: "build",
  enforce: "post",
  generateBundle(_, bundle) {
    const files = Object.keys(bundle).filter((f) => /\.(js|css)$/.test(f) || /(inter|newsreader)-latin-(?!ext).*\.woff2$/.test(f));
    const shell = ["./", "manifest.webmanifest", "icons/icon-192.png", ...files.sort()];
    const source = readFileSync("pwa/sw.js", "utf8");
    const html = bundle["index.html"];
    const page = html?.type === "asset" ? String(html.source) : "";
    const build = createHash("sha256").update(source + page + shell.join()).digest("hex").slice(0, 10);
    this.emitFile({ type: "asset", fileName: "sw.js",
      source: source.replace("__BUILD__", build).replace("__SHELL__", JSON.stringify(shell)) });
  },
});

export default defineConfig({
  plugins: [react(), serviceWorker()],
  base: "./",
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
