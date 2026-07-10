# SEO Blog (powered by AI SEO Machine)

A Next.js markdown blog that writes itself: the [AI SEO Machine](https://github.com/DoableDanny/ai-seo-machine) engine runs daily via GitHub Actions, researches keywords from Google Suggest, writes an article with Claude, and opens a PR for review.

## Setup (once per blog)

1. Edit `seo.config.json` — app name/description/URL, blog title, author, and **seed topics** (the niches to mine keywords from).
2. Add the `ANTHROPIC_API_KEY` repository secret: Settings → Secrets and variables → Actions.
3. Import this repo into [Vercel](https://vercel.com/new) and point your domain at it.
4. Optional: trigger the first article now via Actions → "Daily SEO article" → Run workflow.

## How it works

- `.github/workflows/daily-article.yml` runs daily at 06:00 UTC and calls the shared engine workflow from `DoableDanny/ai-seo-machine` — engine improvements apply here automatically, nothing to update.
- The engine writes `_posts/<slug>.md` + updates `data/keywords.json`, then opens a PR. Vercel builds a preview per PR; merge to publish.

## Customizing the site

Everything under `src/` is yours — redesign freely. The only contract with the engine: posts are markdown files in `_posts/` with `title`, `excerpt`, `coverImage`, `date`, `author`, `ogImage` frontmatter, and `seo.config.json` + `data/keywords.json` stay at the repo root.

## Analytics

Google Analytics 4 is built in but **off by default**. Set the `NEXT_PUBLIC_GA_ID` environment variable (in Vercel: Project Settings → Environment Variables) to your `G-XXXXXXXXXX` measurement ID to enable it. A consent banner with Google Consent Mode v2 is shown by default — nothing is tracked until the visitor accepts; set `NEXT_PUBLIC_ANALYTICS_REQUIRE_CONSENT=false` to skip the banner and track everyone. See `.env.example`. To fire custom events from client components, use `trackEvent(name, params)` from `src/lib/analytics.ts`.

### Getting your measurement ID (Google dashboard)

1. Go to [analytics.google.com](https://analytics.google.com) → **Admin** (gear, bottom left) → **Create → Property**. Name it after this blog.
2. Under the new property: **Data streams → Add stream → Web**. Enter the blog's URL.
3. Copy the **Measurement ID** (`G-XXXXXXXXXX`) shown on the stream page.
4. In Vercel: Project Settings → Environment Variables → add `NEXT_PUBLIC_GA_ID` with that value → **Redeploy**.

Visits appear in GA under Reports → Realtime within a minute or two (visitors must click Accept on the banner unless you disabled it).

## Local development

This blog uses **Yarn** (classic, pinned via `packageManager` in `package.json`).

```bash
yarn install
yarn dev
```
