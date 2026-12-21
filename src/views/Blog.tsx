import { useEffect, useState } from "react";
import { goPath, onNavigate } from "../App";
import { POSTS, postFromPath, postPath } from "../blog";
import { fmtDate, readMins, type Post } from "../blogParse";
import { XLogo } from "../follow";
import { BY_KEY, SITE } from "../routes";

// A plain click on an in-app link navigates without a reload; modified clicks open a new tab as usual.
const internal = (path: string) => ({
  href: path,
  onClick: (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    goPath(path);
  },
});

function setMeta(title: string, description: string) {
  document.title = title;
  document.querySelector('meta[name="description"]')?.setAttribute("content", description);
}

export default function Blog() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => onNavigate(() => setPath(window.location.pathname)), []);
  const post = postFromPath(path);
  const isPostPath = /^\/blog\/./.test(path);
  useEffect(() => {
    if (post) setMeta(`${post.title} · Quantitative FPL`, post.description);
    else { const m = BY_KEY.get("blog")!; setMeta(m.title, m.description); }
  }, [post]);
  if (post) return <PostView post={post} />;
  return <Index missing={isPostPath} />;
}

function Index({ missing }: { missing: boolean }) {
  const m = BY_KEY.get("blog")!;
  return (
    <article className="article blog">
      <div className="kicker">Read</div>
      <h1>{m.h1}</h1>
      <p className="lede">{m.summary}</p>
      {missing && <div className="note">That post could not be found. Here are the others.</div>}
      {POSTS.length === 0 && <p className="muted">The first deep dive is on its way.</p>}
      <ul className="post-list">
        {POSTS.map((p) => (
          <li key={p.slug}>
            <a {...internal(postPath(p.slug))}>
              <div className="byline">{fmtDate(p.date)} · {readMins(p)} min read{p.draft && <> · <b>draft</b></>}</div>
              <h2>{p.title}</h2>
              <p>{p.description}</p>
            </a>
          </li>
        ))}
      </ul>
    </article>
  );
}

function PostView({ post }: { post: Post }) {
  const url = SITE + postPath(post.slug);
  const share = `https://x.com/intent/post?text=${encodeURIComponent(post.title)}&url=${encodeURIComponent(url)}&via=quantitativeFPL`;
  return (
    <article className="article blog">
      <div><a className="side-link" {...internal("/blog")}>← All deep dives</a></div>
      <div className="kicker" style={{ marginTop: 18 }}>{post.kicker ?? "Deep dive"}</div>
      <h1>{post.title}</h1>
      <div className="byline">Quantitative FPL · {fmtDate(post.date)} · {readMins(post)} min read{post.draft && <> · <b>draft (not published)</b></>}</div>
      <div className="post-body" dangerouslySetInnerHTML={{ __html: post.html }} />
      <div className="post-foot byline">
        <a href={share} target="_blank" rel="noopener"><XLogo /> Share on X</a>
        <span>·</span>
        <a {...internal("/blog")}>More deep dives</a>
      </div>
    </article>
  );
}
