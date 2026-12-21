// Emails the owner that an article PR is ready for review.
// Run by generate.yml after the PR is opened, when review_email is on.
//
// Env: PR_URL, BRANCH, FILE_PATH (repo-relative path of the post), GITHUB_REPOSITORY,
//      KIND ("new" | "refresh"), TITLE, plus the EMAIL_* / CLOUDFLARE_* vars from email.ts.
// Optional: AI_WARNINGS, PRIMARY_KEYWORD, EXCERPT, NOTE.
import { button, emailEnvFromProcess, emailLayout, escapeHtml, sendEmail } from "./email.js";

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

export function articleReviewEmail(p: {
  kind: "new" | "refresh";
  title: string;
  prUrl: string;
  fileUrl: string;
  primaryKeyword?: string;
  excerpt?: string;
  warnings?: string;
  note?: string;
}) {
  const heading = p.kind === "new" ? "New article ready to review" : "Article improvement ready to review";
  const warningHtml = p.warnings
    ? `<p style="background:#fff4e5;border-radius:8px;padding:12px;margin:16px 0">⚠️ <b>Edit before merging:</b> ${escapeHtml(p.warnings)}</p>`
    : `<p style="color:#2e7d32;margin:16px 0">✓ AI-phrase check: clean</p>`;
  const html = emailLayout(
    heading,
    `<p style="font-size:18px;font-weight:600;margin:0 0 8px">${escapeHtml(p.title)}</p>
${p.primaryKeyword ? `<p style="color:#666;margin:0 0 8px">Target search: ${escapeHtml(p.primaryKeyword)}</p>` : ""}
${p.excerpt ? `<p style="margin:0 0 8px">${escapeHtml(p.excerpt)}</p>` : ""}
${p.note ? `<p style="margin:0 0 8px">${escapeHtml(p.note)}</p>` : ""}
${p.kind === "new" ? warningHtml : ""}
<p>${button(p.fileUrl, "📖 Read the article")}${button(`${p.prUrl}#partial-pull-merging`, "✅ Merge", "#2e7d32")}</p>
<p style="color:#666;font-size:13px">Merge opens the PR at its merge box: click <b>Squash and merge</b>. Nothing goes live until you do. To skip it, close the PR.</p>`,
  );
  const text = [
    heading,
    "",
    p.title,
    p.primaryKeyword ? `Target search: ${p.primaryKeyword}` : "",
    p.excerpt ?? "",
    p.note ?? "",
    p.kind === "new" ? (p.warnings ? `Edit before merging: ${p.warnings}` : "AI-phrase check: clean") : "",
    "",
    `Read the article: ${p.fileUrl}`,
    `Merge: ${p.prUrl}`,
  ]
    .filter((l, i, a) => l !== "" || a[i - 1] !== "")
    .join("\n");
  return { subject: `${p.kind === "new" ? "Review" : "Review update"}: ${p.title}`, html, text };
}

async function main() {
  const env = emailEnvFromProcess();
  if (!env) {
    throw new Error("review_email is on but CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, EMAIL_FROM or EMAIL_TO is missing");
  }
  const repo = required("GITHUB_REPOSITORY");
  const fileUrl = `https://github.com/${repo}/blob/${encodeURIComponent(required("BRANCH")).replace(/%2F/g, "/")}/${required("FILE_PATH")}`;
  const message = articleReviewEmail({
    kind: process.env.KIND === "refresh" ? "refresh" : "new",
    title: required("TITLE"),
    prUrl: required("PR_URL"),
    fileUrl,
    primaryKeyword: process.env.PRIMARY_KEYWORD,
    excerpt: process.env.EXCERPT,
    warnings: process.env.AI_WARNINGS,
    note: process.env.NOTE,
  });
  await sendEmail(env, message);
  console.log(`Review email sent to ${env.to}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
