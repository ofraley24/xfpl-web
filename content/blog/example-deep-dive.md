---
title: Example deep dive (template)
description: A template post that shows the format. It is a draft, so it appears in npm run dev only and is never deployed.
date: 2026-12-21
kicker: Deep dive
draft: true
---

Copy this file to `content/blog/<your-slug>.md`. The file name becomes the URL: `quantfpl.com/blog/<your-slug>`.
Remove `draft: true` (or set it to `false`) when it is ready, then deploy.

## Front matter

- **title**: the headline, also the link-preview title on X and Bluesky.
- **description**: one or two sentences for search results and link previews.
- **date**: `YYYY-MM-DD`; posts are listed newest first.
- **image** (optional): a 1200×630 preview card, e.g. `/blog/your-slug/card.png` saved under `public/blog/your-slug/`.
  Without one, the site's default card is used.
- **kicker** (optional): the small label above the title. Defaults to "Deep dive".

## Writing

Ordinary Markdown: **bold**, *italic*, [links](/fpl-player-props), lists, quotes and tables.

> A pull quote looks like this.

| Player | xP | P(10+) |
|---|---|---|
| Example A | 6.1 | 18% |
| Example B | 5.4 | 14% |

Images (charts from the card scripts work well):

![Alt text describing the chart](/og.png)

Raw HTML is allowed too, for anything Markdown can't do.
