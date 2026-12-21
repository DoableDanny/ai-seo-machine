// Emails the weekly review. Run by review.yml after any refresh PR is opened.
// Env: REPORT_PATH, plus EMAIL_* / CLOUDFLARE_* (see email.ts).
// Optional: REFRESH_PR_URL, REFRESH_FILE_URL, DATA_COMMIT_URL.
import fs from "node:fs";
import { button, emailEnvFromProcess, emailLayout, escapeHtml, sendEmail } from "./email.js";
import type { ReviewReport } from "./review.js";

const VERDICT_LABEL: Record<string, string> = {
  "too-early": "⏳ Too early to tell",
  "on-track": "✅ On track",
  slow: "🐢 Slower than expected",
  problem: "🚨 Problem",
};

function section(title: string, items: string[]): { html: string; text: string } {
  if (items.length === 0) return { html: "", text: "" };
  return {
    html: `<h2 style="font-size:15px;margin:20px 0 6px">${escapeHtml(title)}</h2><ul style="margin:0;padding-left:20px">${items
      .map((i) => `<li style="margin:4px 0">${escapeHtml(i)}</li>`)
      .join("")}</ul>`,
    text: `${title}\n${items.map((i) => `- ${i}`).join("\n")}\n`,
  };
}

async function main() {
  const env = emailEnvFromProcess();
  if (!env) throw new Error("CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, EMAIL_FROM or EMAIL_TO is missing");
  const report = JSON.parse(fs.readFileSync(process.env.REPORT_PATH ?? "", "utf8")) as ReviewReport;
  const { review, metrics } = report;
  const needsYou = [...report.dataProblems.map((p) => `Data access problem: ${p}`), ...review.needsOwner];

  const parts = [
    section("🙋 Needs you", needsYou),
    section("What's happening", review.happening),
    section("Working", review.working),
    section("Not working", review.notWorking),
    section("What I did this week", report.actionsTaken),
  ];
  const refreshButtons =
    process.env.REFRESH_PR_URL && process.env.REFRESH_FILE_URL
      ? `<p>${button(process.env.REFRESH_FILE_URL, "📖 Read the improved article")}${button(`${process.env.REFRESH_PR_URL}#partial-pull-merging`, "✅ Merge", "#2e7d32")}</p>`
      : "";
  const statLine = `Last 28 days in Google: ${metrics.clicks28d} clicks, ${metrics.impressions28d} impressions · Indexed articles: ${metrics.indexedPosts}/${metrics.totalPosts}${
    metrics.pageViews7d !== null ? ` · Page views (7 days): ${metrics.pageViews7d}` : ""
  }`;

  const html = emailLayout(
    `Weekly SEO review: ${new URL(report.site).hostname}`,
    `<p style="font-size:16px;font-weight:600;margin:0 0 4px">${escapeHtml(VERDICT_LABEL[review.verdict] ?? review.verdict)}</p>
<p style="margin:0 0 8px">${escapeHtml(review.headline)}</p>
<p style="color:#666;font-size:13px;margin:0 0 8px">${escapeHtml(statLine)}</p>
${parts.map((p) => p.html).join("")}
${refreshButtons}
${process.env.DATA_COMMIT_URL ? `<p style="color:#666;font-size:13px;margin-top:20px">What I learned is saved in <a href="${escapeHtml(process.env.DATA_COMMIT_URL)}">data/seo-learnings.md</a>.</p>` : ""}`,
  );
  const text = [
    `Weekly SEO review: ${report.site}`,
    VERDICT_LABEL[review.verdict] ?? review.verdict,
    review.headline,
    statLine,
    "",
    ...parts.map((p) => p.text),
    process.env.REFRESH_PR_URL ? `Improved article PR: ${process.env.REFRESH_PR_URL}` : "",
    process.env.DATA_COMMIT_URL ? `Learnings: ${process.env.DATA_COMMIT_URL}` : "",
  ].join("\n");

  const subject = `${needsYou.length > 0 ? "🙋 " : ""}SEO week: ${review.headline}`.slice(0, 140);
  await sendEmail(env, { subject, html, text });
  console.log(`Weekly review email sent to ${env.to}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
