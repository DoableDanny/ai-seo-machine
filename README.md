# AI SEO Machine

Autopilot SEO blogs for your apps. Once a day, per blog, this engine:

1. Expands your seed topics into search queries (Claude)
2. Harvests real long-tail keywords from Google autocomplete
3. Ranks them and picks today's best target (Claude, structured output)
4. Writes a genuinely useful long-form article around it (Claude)
5. Opens a PR on the blog repo — Vercel builds a preview, you merge to publish

**Hub-and-spoke:** this repo is the engine. Each app's blog is its own repo with just content, a `seo.config.json`, and a ~10-line workflow that calls the engine. Improve a prompt here and every blog picks it up on its next run — nothing to install or update in blog repos.

```
ai-seo-machine (this repo)                 blog repos (one per app)
├── engine/            TypeScript pipeline    ├── _posts/*.md        ← articles land here
├── .github/workflows/                        ├── data/keywords.json ← keyword history
│   └── generate.yml   reusable workflow  ◄── ├── seo.config.json    ← app + seed topics
├── template/          complete blog site     └── .github/workflows/daily-article.yml
└── scripts/new-blog.sh                           (10 lines: cron + uses: generate.yml@main)
```

## Create a new blog (~5 minutes)

```bash
export ANTHROPIC_API_KEY=sk-ant-...
./scripts/new-blog.sh my-app-blog
```

Then:
1. Edit `seo.config.json` in the new repo — app name/description/URL and **seed topics**.
2. Import the repo into [Vercel](https://vercel.com/new), point a domain at it.
3. Optionally trigger the first article: Actions → "Daily SEO article" → Run workflow.

Articles arrive daily at 06:00 UTC as PRs. Weekly routine: skim the Vercel previews, merge the good ones.

## Add the machine to an EXISTING Next.js site

1. Copy from `template/`: `seo.config.json` (edit it), `data/keywords.json`, `.github/workflows/daily-article.yml`.
2. Make sure the site renders markdown posts from `_posts/` with this frontmatter: `title`, `excerpt`, `coverImage`, `date`, `author {name, picture}`, `ogImage {url}` (steal `src/app/posts/` + `src/lib/api.ts` from the template if you don't have a blog yet).
3. If the Next.js site lives in a subfolder of the repo, set the workflow input: `with: { site_dir: path/to/site }` and move `seo.config.json`/`data/` into that folder.
4. Add the `ANTHROPIC_API_KEY` repo secret.

## The engine ↔ blog contract

The engine only ever touches two paths in a blog repo (relative to `site_dir`):
- writes `_posts/<slug>.md` (path configurable via `seo.config.json` → `seo.postsDir`)
- reads/writes `data/keywords.json`
- reads `seo.config.json`

Everything else — design, pages, components — belongs to the blog and is never modified.

## Updating the engine

Push to `main` here; all blogs use the new engine on their next scheduled run (the caller workflow resolves `@main` at run time). CI on this repo typechecks the engine and builds the template before anything lands on `main`. If you ever want release gating, tag a `v1` and have blogs reference `@v1` instead.

## Engine development

```bash
cd engine
npm install
export ANTHROPIC_API_KEY=sk-ant-...
npx tsx src/index.ts --site-dir ../template   # generates a real article into template/_posts
npm run typecheck
```

Model: `claude-opus-4-8` (override with `SEO_MACHINE_MODEL` for cheap test runs). Cost is roughly $0.10–0.20 per article.

## Costs & limits

- ~3 Claude calls per article; the article itself dominates (~2k words).
- Google autocomplete is an unofficial endpoint; the engine rate-limits itself (300ms between seeds) and fails soft per seed.
- GitHub Actions: free for public repos; scheduled runs may be delayed a few minutes by GitHub.
