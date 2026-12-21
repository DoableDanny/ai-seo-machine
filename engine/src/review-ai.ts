// Claude calls for the weekly review: analyse the data, then optionally rewrite
// one under-performing article.
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { AI_TELL_PHRASES, appContext, client, MODEL } from "./claude.js";
import type { SeoConfig } from "./config.js";

const ReviewSchema = z.object({
  verdict: z
    .enum(["too-early", "on-track", "slow", "problem"])
    .describe("Honest overall state of the site's SEO"),
  headline: z.string().describe("One plain sentence summarising the week, with a number in it"),
  happening: z.array(z.string()).describe("3-6 factual bullets with numbers: indexing, impressions, clicks, positions, traffic"),
  working: z.array(z.string()).describe("What is working, with evidence. Empty if nothing is yet"),
  notWorking: z.array(z.string()).describe("What is not working or is worrying, with evidence. Be blunt"),
  needsOwner: z
    .array(z.string())
    .describe("Only things automation cannot do and that genuinely need the owner (e.g. broken access, manual penalty). Usually empty"),
  learnings: z
    .string()
    .describe("The full updated learnings file in markdown (max ~40 lines). Keep lessons still supported by data, drop ones the data contradicts, add new ones. Each lesson cites its evidence and the date"),
  priorityQueries: z
    .array(z.object({ query: z.string(), reason: z.string() }))
    .describe("Up to 8 searches the site already gets impressions for, with no dedicated article, that the next articles should target. Empty if there is no data"),
  refreshSlug: z.string().describe('Slug of ONE existing article to improve this week, or "" for none'),
  refreshQueries: z.array(z.string()).describe("Searches the refreshed article should cover better. Empty if refreshSlug is empty"),
  refreshReason: z.string().describe('Why this article, with its numbers. "" if refreshSlug is empty'),
});

export type Review = z.infer<typeof ReviewSchema>;

export async function analyseWeek(config: SeoConfig, data: unknown, learnings: string): Promise<Review> {
  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    output_config: { format: zodOutputFormat(ReviewSchema) },
    messages: [
      {
        role: "user",
        content: `${appContext(config)}

You run the SEO for this blog. Once a week you look at the real data, decide what it means, update what we have learned, and choose actions that automation will carry out: which searches the next articles should target, and at most one existing article to improve. The owner is busy: they read a short email and only act when something truly needs them.

Be honest and specific. Do not pad, cheerlead or invent explanations the data does not support. Typical timelines for a new site: Google takes days to weeks to index new pages, and new articles usually need 2-6 months to rank well. "Too early" is a valid verdict, but say what you would expect to see by when, so a later week can tell whether things have stalled. If pages are not being indexed weeks after the sitemap was submitted, if impressions collapse, or if Search Console shows problems, call it a problem plainly.

Data notes: Search Console data lags 2-3 days. Cloudflare traffic includes some bots, so treat it as rough. Position is the average ranking (1 = top of page 1, 11+ = page 2 or later).

Rules for priorityQueries: only searches present in the Search Console query data, not covered by an existing article's main topic, and relevant to ${config.app.name}.
Rules for refresh: only an article at least 21 days old that gets impressions but ranks around position 8-30 or has a low click rate, and only if it was not refreshed in the last 6 weeks (see history). Otherwise leave refreshSlug empty.

Current learnings file:
${learnings || "(empty: this is the first review)"}

This week's data (JSON):
${JSON.stringify(data, null, 1)}`,
      },
    ],
  });
  if (!response.parsed_output) throw new Error("Claude returned no review");
  return response.parsed_output;
}

export async function rewriteArticle(
  config: SeoConfig,
  article: { title: string; body: string },
  targetQueries: string[],
  reason: string,
  learnings: string,
): Promise<string> {
  const stream = client.messages.stream({
    model: MODEL,
    max_tokens: 64000,
    thinking: { type: "adaptive" },
    messages: [
      {
        role: "user",
        content: `${appContext(config)}

Improve this existing blog article so it better satisfies the searches it is already being shown for in Google.

Title (keep it; the URL depends on it): ${article.title}
Searches to cover better: ${targetQueries.join(", ")}
Why it was picked: ${reason}
${learnings ? `\nWhat this site has learned from its real Google data:\n${learnings}\n` : ""}
Rules:
- Keep what is already good. Add or rework sections so each target search gets a direct, specific answer; use a target search in a "## " heading where it reads naturally.
- Output ONLY the full revised markdown body (no frontmatter, no "# " title).
- Do not fabricate statistics, studies, quotes, or personal experience.
- Never use these words or phrases: ${AI_TELL_PHRASES.join(", ")}. At most two em dashes. No "It isn't X. It's Y." reframes.
- Keep any existing links to ${config.app.url}; do not add more than one new mention of ${config.app.name}.

Current article:
${article.body}`,
      },
    ],
  });
  const message = await stream.finalMessage();
  const body = message.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  if (body.length < Math.min(500, article.body.length * 0.5)) {
    throw new Error(`Rewritten article suspiciously short (${body.length} chars) — stop_reason: ${message.stop_reason}`);
  }
  return body;
}
