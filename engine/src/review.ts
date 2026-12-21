// Weekly SEO review: read Search Console + Cloudflare, let Claude judge the week,
// update what the site has learned, set priority searches for the generator,
// and optionally rewrite one under-performing article (opened as a PR by review.yml).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import matter from "gray-matter";
import { lintArticle } from "./claude.js";
import { fetchTraffic, type TrafficSummary } from "./cloudflare.js";
import { loadConfig } from "./config.js";
import { GscClient, gscEnvFromProcess } from "./gsc.js";
import {
  loadHistory,
  loadLearnings,
  saveHistory,
  saveLearnings,
  savePriority,
  type HistoryEntry,
} from "./learnings.js";
import { analyseWeek, rewriteArticle, type Review } from "./review-ai.js";

const DAY = 24 * 3600 * 1000;
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

type Post = { slug: string; title: string; date: string; ageDays: number; file: string; url: string };

function parseArgs(): { siteDir: string } {
  const args = process.argv.slice(2);
  const i = args.indexOf("--site-dir");
  return { siteDir: path.resolve(i !== -1 && args[i + 1] ? args[i + 1] : ".") };
}

function loadPosts(postsDir: string, blogUrl: string): Post[] {
  if (!fs.existsSync(postsDir)) return [];
  return fs
    .readdirSync(postsDir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => {
      const { data } = matter(fs.readFileSync(path.join(postsDir, f), "utf8"));
      const slug = f.replace(/\.md$/, "");
      const date = new Date(data.date ?? 0);
      return {
        slug,
        title: String(data.title ?? slug),
        date: isoDate(date),
        ageDays: Math.floor((Date.now() - date.getTime()) / DAY),
        file: path.join(postsDir, f),
        url: `${blogUrl.replace(/\/$/, "")}/${slug}`,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

function writeOutputs(outputs: Record<string, string>): void {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) return;
  fs.appendFileSync(
    file,
    Object.entries(outputs)
      .map(([k, v]) => `${k}=${v.replace(/\r?\n/g, " ")}`)
      .join("\n") + "\n",
  );
}

export type ReviewReport = {
  site: string;
  review: Review;
  actionsTaken: string[];
  dataProblems: string[];
  metrics: { clicks28d: number; impressions28d: number; indexedPosts: number; totalPosts: number; pageViews7d: number | null };
};

async function main() {
  const { siteDir } = parseArgs();
  const config = loadConfig(siteDir);
  const postsDir = path.join(siteDir, config.seo.postsDir);
  const posts = loadPosts(postsDir, config.site.url);
  const origin = new URL(config.site.url).origin;
  const host = new URL(origin).hostname.replace(/^www\./, "");
  const property = process.env.GSC_PROPERTY || `sc-domain:${host}`;
  const dataProblems: string[] = [];
  console.log(`Weekly SEO review for ${origin} (${posts.length} posts, property ${property})`);

  // --- Search Console ---
  const end = new Date(Date.now() - 3 * DAY);
  const cur = { startDate: isoDate(new Date(end.getTime() - 27 * DAY)), endDate: isoDate(end) };
  const prev = {
    startDate: isoDate(new Date(end.getTime() - 55 * DAY)),
    endDate: isoDate(new Date(end.getTime() - 28 * DAY)),
  };
  let gsc: Record<string, unknown> = { available: false };
  let clicks28d = 0;
  let impressions28d = 0;
  let indexedPosts = 0;
  const gscEnv = gscEnvFromProcess();
  if (!gscEnv) {
    dataProblems.push("Search Console credentials (GSC_CLIENT_ID / GSC_CLIENT_SECRET / GSC_REFRESH_TOKEN) are not set");
  } else {
    try {
      const g = new GscClient(gscEnv);
      const sites = await g.listSites();
      if (!sites.some((s) => s.siteUrl === property)) {
        throw new Error(`Search Console property ${property} is not visible to the connected Google account`);
      }
      const round = (rows: { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }[]) =>
        rows.map((r) => ({
          key: r.keys.join(" | "),
          clicks: r.clicks,
          impressions: r.impressions,
          ctr: Math.round(r.ctr * 1000) / 10,
          position: Math.round(r.position * 10) / 10,
        }));
      const [pagesCur, pagesPrev, queriesCur, pageQueries, sitemaps] = await Promise.all([
        g.searchAnalytics(property, { ...cur, dimensions: ["page"] }),
        g.searchAnalytics(property, { ...prev, dimensions: ["page"] }),
        g.searchAnalytics(property, { ...cur, dimensions: ["query"], rowLimit: 100 }),
        g.searchAnalytics(property, { ...cur, dimensions: ["page", "query"], rowLimit: 300 }),
        g.listSitemaps(property),
      ]);
      clicks28d = pagesCur.reduce((n, r) => n + r.clicks, 0);
      impressions28d = pagesCur.reduce((n, r) => n + r.impressions, 0);
      const inspections = [];
      for (const url of [origin + "/", ...posts.slice(0, 25).map((p) => p.url)]) {
        try {
          inspections.push(await g.inspectUrl(property, url));
        } catch (err) {
          inspections.push({ url, verdict: "ERROR", coverageState: (err as Error).message, lastCrawlTime: null, pageFetchState: null });
        }
      }
      indexedPosts = inspections.filter((i) => i.url !== origin + "/" && i.verdict === "PASS").length;
      gsc = {
        available: true,
        property,
        windows: { current: cur, previous: prev },
        totals: {
          current: { clicks: clicks28d, impressions: impressions28d },
          previous: {
            clicks: pagesPrev.reduce((n, r) => n + r.clicks, 0),
            impressions: pagesPrev.reduce((n, r) => n + r.impressions, 0),
          },
        },
        pagesCurrent: round(pagesCur),
        pagesPrevious: round(pagesPrev),
        topQueries: round(queriesCur),
        pageQueries: round(pageQueries),
        sitemaps,
        indexing: inspections,
      };
    } catch (err) {
      dataProblems.push(`Search Console: ${(err as Error).message}`);
    }
  }

  // --- Cloudflare ---
  let traffic: TrafficSummary | null = null;
  const cfToken = process.env.CLOUDFLARE_API_TOKEN;
  const zoneId = process.env.CLOUDFLARE_ZONE_ID;
  if (cfToken && zoneId) {
    try {
      traffic = await fetchTraffic(cfToken, zoneId);
    } catch (err) {
      dataProblems.push(`Cloudflare analytics: ${(err as Error).message}`);
    }
  }
  const pageViews7d = traffic ? traffic.days.reduce((n, d) => n + d.pageViews, 0) : null;

  // --- Claude ---
  const history = loadHistory(siteDir);
  const learnings = loadLearnings(siteDir);
  const review = await analyseWeek(
    config,
    {
      today: isoDate(new Date()),
      site: origin,
      posts: posts.map(({ slug, title, date, ageDays, url }) => ({ slug, title, date, ageDays, url })),
      searchConsole: gsc,
      cloudflareTraffic7d: traffic ?? "unavailable",
      dataProblems,
      previousWeeks: history.slice(-12),
    },
    learnings,
  );
  console.log(`Verdict: ${review.verdict} — ${review.headline}`);

  // --- Actions ---
  const actionsTaken: string[] = [];
  saveLearnings(siteDir, review.learnings);
  actionsTaken.push("Updated the learnings file; the article generator follows it from the next article on.");

  const queries = review.priorityQueries.slice(0, 8);
  savePriority(siteDir, queries);
  if (queries.length > 0) {
    actionsTaken.push(`Queued ${queries.length} priority searches for upcoming articles: ${queries.map((q) => `"${q.query}"`).join(", ")}.`);
  }

  // Code-side guard on top of Claude's judgement: old enough, not refreshed recently.
  const target = posts.find((p) => p.slug === review.refreshSlug);
  const recentlyRefreshed = history.some(
    (h) => h.refreshedSlug === review.refreshSlug && Date.now() - new Date(h.date).getTime() < 42 * DAY,
  );
  let refreshed: { slug: string; title: string; file: string; warnings: string } | null = null;
  if (review.refreshSlug && target && target.ageDays >= 21 && !recentlyRefreshed) {
    const raw = fs.readFileSync(target.file, "utf8");
    const parsed = matter(raw);
    const newBody = await rewriteArticle(
      config,
      { title: target.title, body: parsed.content.trim() },
      review.refreshQueries,
      review.refreshReason,
      review.learnings,
    );
    // Keep the original frontmatter text byte-for-byte; only the body changes.
    const frontmatter = raw.slice(0, raw.length - parsed.content.length).trimEnd();
    fs.writeFileSync(target.file, `${frontmatter}\n\n${newBody}\n`);
    refreshed = { slug: target.slug, title: target.title, file: target.file, warnings: lintArticle(newBody).join(", ") };
    actionsTaken.push(`Rewrote "${target.title}" to target ${review.refreshQueries.map((q) => `"${q}"`).join(", ")} (PR below).`);
  }

  const metrics = { clicks28d, impressions28d, indexedPosts, totalPosts: posts.length, pageViews7d };
  const entry: HistoryEntry = {
    date: isoDate(new Date()),
    verdict: review.verdict,
    headline: review.headline,
    ...metrics,
    refreshedSlug: refreshed?.slug ?? null,
  };
  saveHistory(siteDir, [...history, entry]);

  const report: ReviewReport = { site: origin, review, actionsTaken, dataProblems, metrics };
  const reportPath = path.join(process.env.RUNNER_TEMP ?? os.tmpdir(), "seo-review-report.json");
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`Report written to ${reportPath}`);

  writeOutputs({
    report_path: reportPath,
    refresh_slug: refreshed?.slug ?? "",
    refresh_title: refreshed?.title ?? "",
    refresh_file: refreshed ? path.relative(siteDir, refreshed.file) : "",
    refresh_reason: review.refreshReason,
    refresh_warnings: refreshed?.warnings ?? "",
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
