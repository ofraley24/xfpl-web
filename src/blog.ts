import { parsePost, slugFromFile, sortPosts } from "./blogParse";

const files = import.meta.glob("../content/blog/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

// Drafts appear in `npm run dev` only.
export const POSTS = sortPosts(
  Object.entries(files)
    .filter(([, raw]) => raw)                                   // drafts are emptied in builds (vite.config.ts)
    .map(([f, raw]) => parsePost(slugFromFile(f), raw))
    .filter((p) => import.meta.env.DEV || !p.draft),
);

export const postPath = (slug: string) => `/blog/${slug}`;

// "/blog/<slug>" -> the post, or null for the index (or an unknown slug).
export function postFromPath(pathname: string) {
  const m = /^\/blog\/([^/]+?)(?:\.html)?\/?$/.exec(pathname);
  return m ? POSTS.find((p) => p.slug === m[1]) ?? null : null;
}
