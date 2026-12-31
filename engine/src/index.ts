import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import matter from "gray-matter";
import { loadConfig } from "./config.js";
import {
  expandSeeds,
  lintArticle,
  pickArticleStyle,
  rankKeywords,
  writeArticle,
  type Ranking,
} from "./claude.js";
import { fetchSuggestions } from "./suggest.js";
import { addCandidates, loadStore, markUsed, saveStore } from "./store.js";
import { loadLearnings, loadPriority } from "./learnings.js";

function parseArgs(): { siteDir: string } {
  const args = process.argv.slice(2);
  const i = args.indexOf("--site-dir");
  const siteDir = i !== -1 && args[i + 1] ? args[i + 1] : ".";
  return { siteDir: path.resolve(siteDir) };
}

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[''"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

type ExistingPost = { title: string; opening: string; date: number };

function getExistingPosts(postsDir: string): ExistingPost[] {
  if (!fs.existsSync(postsDir)) return [];
  return fs
    .readdirSync(postsDir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => {
      try {
        const { data, content } = matter(fs.readFileSync(path.join(postsDir, f), "utf8"));
        if (typeof data.title !== "string") return null;
        const firstParagraph = content.trim().split(/\n\s*\n/)[0] ?? "";
        const opening = firstParagraph.split(/(?<=[.!?])\s/)[0]?.slice(0, 200) ?? "";
        return { title: data.title, opening, date: new Date(data.date ?? 0).getTime() || 0 };
      } catch {
        return null;
      }
    })
    .filter((p): p is ExistingPost => p !== null)
    .sort((a, b) => b.date - a.date);
}

// JSON.stringify produces valid double-quoted YAML scalars.
function buildFrontmatter(
  ranking: Ranking,
  config: ReturnType<typeof loadConfig>,
  date: string,
): string {
  const cover = config.seo.defaultCoverImage;
  return [
    "---",
    `title: ${JSON.stringify(ranking.proposedTitle)}`,
    `excerpt: ${JSON.stringify(ranking.metaDescription)}`,
    ...(cover ? [`coverImage: ${JSON.stringify(cover)}`] : []),
    `date: ${JSON.stringify(date)}`,
    "author:",
    `  name: ${JSON.stringify(config.author.name)}`,
    `  picture: ${JSON.stringify(config.author.picture)}`,
    ...(cover ? ["ogImage:", `  url: ${JSON.stringify(cover)}`] : []),
    "---",
  ].join("\n");
}

function writeWorkflowOutputs(outputs: Record<string, string>): void {
  const githubOutput = process.env.GITHUB_OUTPUT;
  if (!githubOutput) return;
  const lines = Object.entries(outputs)
    .map(([key, value]) => `${key}=${value.replace(/\r?\n/g, " ")}`)
    .join("\n");
  fs.appendFileSync(githubOutput, lines + "\n");
}

async function main() {
  const { siteDir } = parseArgs();
  console.log(`AI SEO Machine — generating article for site: ${siteDir}`);

  const config = loadConfig(siteDir);

  // Master off-switch: a blog can pause the machine via seo.config.json without
  // deleting its workflow. We signal "skipped" so the caller workflow can skip
  // the commit/PR step cleanly instead of failing on an empty commit.
  if (!config.enabled) {
    console.log(
      'SEO machine is disabled for this site (seo.config.json → "enabled": false). Skipping.',
    );
    writeWorkflowOutputs({ skipped: "true" });
    return;
  }

  const store = loadStore(siteDir);
  const postsDir = path.join(siteDir, config.seo.postsDir);
  const existingPosts = getExistingPosts(postsDir);
  // Articles still waiting in open PRs aren't on disk yet, but a second article
  // on the same topic would still compete with them once both are merged.
  const pendingTitles = (process.env.PENDING_ARTICLE_TITLES ?? "")
    .split("\n")
    .map((t) => t.replace(/^New article:\s*/, "").trim())
    .filter(Boolean);
  if (pendingTitles.length > 0) console.log(`Articles in open PRs: ${pendingTitles.join("; ")}`);
  const existingTitles = [...existingPosts.map((p) => p.title), ...pendingTitles];
  const recentOpenings = existingPosts.slice(0, 8).map((p) => p.opening).filter(Boolean);

  // 1. Expand seed topics into autocomplete-friendly queries
  const seeds = await expandSeeds(config);
  console.log(`Seeds (${seeds.length}): ${seeds.join(", ")}`);

  // 2. Harvest real searches from Google autocomplete
  let harvested = 0;
  for (const seed of seeds) {
    try {
      const suggestions = await fetchSuggestions(seed, config.seo.language);
      harvested += addCandidates(store, suggestions, seed);
      // be polite to the unofficial endpoint
      await new Promise((r) => setTimeout(r, 300));
    } catch (err) {
      console.warn(`Suggest failed for "${seed}": ${(err as Error).message}`);
    }
  }
  saveStore(siteDir, store);
  const candidates = store.keywords
    .filter((k) => k.status === "candidate")
    .map((k) => k.keyword);
  console.log(`Harvested ${harvested} new keywords; ${candidates.length} candidates total`);
  if (candidates.length === 0) {
    throw new Error("No candidate keywords available — check seed topics and Suggest access");
  }

  // 3. Rank and pick today's keyword
  const usedKeywords = store.keywords.filter((k) => k.status === "used").map((k) => k.keyword);
  const usedSet = new Set(usedKeywords.map((k) => k.toLowerCase()));
  const learnings = loadLearnings(siteDir);
  const priorityQueries = loadPriority(siteDir).filter((q) => !usedSet.has(q.query.toLowerCase()));
  if (learnings) console.log("Using learnings from data/seo-learnings.md");
  if (priorityQueries.length > 0) console.log(`Priority searches: ${priorityQueries.map((q) => q.query).join(", ")}`);
  const ranking = await rankKeywords(config, candidates, existingTitles, usedKeywords, learnings, priorityQueries);
  console.log(`Primary keyword: ${ranking.primaryKeyword}`);
  console.log(`Title: ${ranking.proposedTitle}`);

  // 4. Write the article
  const style = pickArticleStyle();
  console.log(`Style: ${style.format}; ${style.length} words; FAQ: ${style.includeFaq}`);
  const body = await writeArticle(config, ranking, existingTitles, recentOpenings, style, learnings);
  const warnings = lintArticle(body, [ranking.primaryKeyword, ...ranking.secondaryKeywords]);
  if (warnings.length > 0) console.warn(`AI-tell warnings: ${warnings.join(", ")}`);

  // 5. Write the post file
  let slug = slugify(ranking.proposedTitle);
  if (fs.existsSync(path.join(postsDir, `${slug}.md`))) {
    slug = `${slug}-${new Date().toISOString().slice(0, 10)}`;
  }
  const date = new Date().toISOString();
  const postPath = path.join(postsDir, `${slug}.md`);
  fs.mkdirSync(postsDir, { recursive: true });
  fs.writeFileSync(postPath, `${buildFrontmatter(ranking, config, date)}\n\n${body}\n`);
  console.log(`Wrote ${postPath} (${body.length} chars)`);

  // 6. Mark the keyword used
  markUsed(store, ranking.primaryKeyword, slug);
  saveStore(siteDir, store);

  // 7. Outputs for the GitHub Actions workflow
  const prBodyPath = path.join(process.env.RUNNER_TEMP ?? os.tmpdir(), "seo-machine-pr-body.md");
  fs.writeFileSync(
    prBodyPath,
    [
      `## New article: ${ranking.proposedTitle}`,
      "",
      `**Primary keyword:** ${ranking.primaryKeyword}`,
      `**Secondary keywords:** ${ranking.secondaryKeywords.join(", ")}`,
      "",
      `**Why this keyword:** ${ranking.rationale}`,
      "",
      `**Format:** ${style.format} (${style.length} words, FAQ: ${style.includeFaq ? "yes" : "no"})`,
      "",
      warnings.length > 0
        ? `**⚠️ AI-sounding patterns to edit before merging:** ${warnings.join(", ")}`
        : "**AI-tell check:** clean",
      "",
      "---",
      "Generated by [AI SEO Machine](https://github.com/DoableDanny/ai-seo-machine). Review the Vercel preview, then merge to publish.",
    ].join("\n"),
  );
  writeWorkflowOutputs({
    skipped: "false",
    slug,
    title: ranking.proposedTitle,
    primary_keyword: ranking.primaryKeyword,
    pr_body_path: prBodyPath,
    post_file: path.relative(siteDir, postPath),
    excerpt: ranking.metaDescription,
    ai_warnings: warnings.join(", "),
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
