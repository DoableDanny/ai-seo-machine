# SEO Blog (Astro)

A complete, fully static [Astro](https://astro.build) blog wired to the
[AI SEO Machine](https://github.com/DoableDanny/ai-seo-machine). Once a day the
machine opens a PR with a new article; you review the preview and merge to
publish.

This is the Astro counterpart to the Next.js `template/`. Pick whichever fits
your stack — the engine treats both identically.

## Quick start

This blog uses **Yarn** (classic, pinned via `packageManager` in `package.json`).

```bash
yarn install
yarn dev           # http://localhost:4321
```

Then:

1. Edit `seo.config.json` — your app name/description/URL and **seed topics**.
2. Add the `ANTHROPIC_API_KEY` repository secret (Settings → Secrets → Actions).
3. Deploy the `dist/` output anywhere static (Cloudflare Pages, Netlify, Vercel, GitHub Pages).
4. Optionally trigger the first article: Actions → "Daily SEO article" → Run workflow.

## How the pieces fit

```
seo.config.json          app details + seed topics (the engine reads this)
data/keywords.json       keyword history (the engine reads/writes this)
_posts/*.md              articles land here (the engine writes these)
src/content.config.ts    Astro reads _posts/ via a glob content collection
src/pages/index.astro    blog index
src/pages/posts/[slug]   article page
.github/workflows/daily-article.yml   10-line caller for the shared engine
```

The engine only ever touches `_posts/`, `data/keywords.json` and
`seo.config.json`. Everything else — layout, styling, components — is yours.

## Article frontmatter

The engine writes this shape; `src/content.config.ts` validates it:

```yaml
title: "..."
excerpt: "..."
coverImage: "/assets/blog/default/cover.svg"
date: "2024-01-01T09:00:00.000Z"
author:
  name: "..."
  picture: "/assets/blog/authors/default.svg"
ogImage:
  url: "/assets/blog/default/cover.svg"
```

## Turning the machine off

Set `"enabled": false` at the top of `seo.config.json`. The daily run then
skips cleanly — no PR, no failed workflow. Set it back to `true` to resume. You
can also just disable or delete `.github/workflows/daily-article.yml`.

## Make it your own

Restyle freely — swap the tokens in `src/styles/global.css`, edit the layout
and components. As long as `_posts/` markdown keeps rendering, the machine
keeps working.
