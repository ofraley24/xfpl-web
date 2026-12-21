// Blog posts: Markdown files in content/blog/<slug>.md, each starting with a front-matter block:
//
//   ---
//   title: Why the model likes defenders this week
//   description: One or two sentences for search results and link previews (~150 characters).
//   date: 2026-12-21
//   image: /blog/my-post/card.png     (optional: link-preview image, 1200x630, under public/)
//   kicker: Deep dive                 (optional: the small label above the title)
//   draft: true                       (optional: shown by `npm run dev` only, never built or deployed)
//   ---
//
// Pure functions only: used by the app (src/blog.ts) and by the build (vite.config.ts), which writes a static page per post.
import { Marked } from "marked";

export interface Post {
  slug: string;
  title: string;
  description: string;
  date: string;        // YYYY-MM-DD
  image?: string;
  kicker?: string;
  draft: boolean;
  html: string;        // the body rendered to HTML
  words: number;
}

const md = new Marked({ gfm: true });

export function parsePost(slug: string, raw: string): Post {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw);
  if (!m) throw new Error(`blog post ${slug}: no front matter (--- ... ---) at the top`);
  const meta: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^(\w+):\s*(.*)$/.exec(line.trim());
    if (kv) meta[kv[1]] = kv[2].replace(/^["']|["']$/g, "");
  }
  for (const k of ["title", "description", "date"]) if (!meta[k]) throw new Error(`blog post ${slug}: front matter has no ${k}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.date)) throw new Error(`blog post ${slug}: date must be YYYY-MM-DD`);
  const body = m[2];
  return {
    slug, title: meta.title, description: meta.description, date: meta.date,
    image: meta.image || undefined, kicker: meta.kicker || undefined,
    draft: meta.draft === "true",
    html: md.parse(body, { async: false }) as string,
    words: body.split(/\s+/).filter(Boolean).length,
  };
}

// Newest first.
export const sortPosts = (ps: Post[]) => [...ps].sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));

export const slugFromFile = (file: string) => file.replace(/^.*[\\/]/, "").replace(/\.md$/, "");

export const fmtDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export const readMins = (p: Post) => Math.max(1, Math.round(p.words / 230));
