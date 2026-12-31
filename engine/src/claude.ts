import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { SeoConfig } from "./config.js";

// Override with SEO_MACHINE_MODEL for cheaper test runs.
export const MODEL = process.env.SEO_MACHINE_MODEL ?? "claude-opus-4-8";

export const client = new Anthropic();

const SeedsSchema = z.object({
  seeds: z
    .array(z.string())
    .describe("Short search queries to feed into Google autocomplete"),
});

const RankingSchema = z.object({
  primaryKeyword: z
    .string()
    .describe("The single best keyword to build today's article around"),
  secondaryKeywords: z
    .array(z.string())
    .describe("2-4 related keywords to weave naturally into the article"),
  proposedTitle: z
    .string()
    .describe(
      "SEO article title containing the primary keyword, compelling to click, under 65 characters",
    ),
  metaDescription: z
    .string()
    .describe(
      "Meta description / excerpt for the article, 140-160 characters, containing the primary keyword",
    ),
  rationale: z
    .string()
    .describe(
      "One short paragraph: why this keyword was picked over the others (intent, competition, relevance to the app)",
    ),
});

export type Ranking = z.infer<typeof RankingSchema>;

export function appContext(config: SeoConfig): string {
  return [
    `App being marketed: ${config.app.name} (${config.app.url})`,
    `What it does: ${config.app.description}`,
    `Blog: ${config.site.title} — ${config.site.tagline}`,
    `Content language: ${config.seo.language}`,
    ...(config.seo.internalLinks.length > 0
      ? [
          "Other pages on this site:",
          ...config.seo.internalLinks.map((l) => `- ${l.title} (${l.url}): ${l.description}`),
        ]
      : []),
  ].join("\n");
}

export async function expandSeeds(config: SeoConfig): Promise<string[]> {
  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 2000,
    thinking: { type: "adaptive" },
    output_config: { format: zodOutputFormat(SeedsSchema) },
    messages: [
      {
        role: "user",
        content: `${appContext(config)}

Base seed topics chosen by the owner: ${config.seo.seedTopics.join(", ")}

Generate 8-12 short search queries (2-4 words each) that people interested in these topics might start typing into Google. Include the base topics themselves plus variations: question starters ("how to ..."), comparisons, use cases, and adjacent niches likely to attract people who would use this app. These will be fed to Google autocomplete to harvest real long-tail keywords, so keep them broad enough to trigger suggestions.`,
      },
    ],
  });
  const parsed = response.parsed_output;
  if (!parsed || parsed.seeds.length === 0) {
    throw new Error("Claude returned no seed queries");
  }
  return parsed.seeds;
}

export async function rankKeywords(
  config: SeoConfig,
  candidates: string[],
  existingTitles: string[],
  usedKeywords: string[],
  learnings = "",
  priorityQueries: { query: string; reason: string }[] = [],
): Promise<Ranking> {
  // Bound the prompt: freshest candidates last in, first considered.
  const shortlist = candidates.slice(-400);
  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 3000,
    thinking: { type: "adaptive" },
    output_config: { format: zodOutputFormat(RankingSchema) },
    messages: [
      {
        role: "user",
        content: `${appContext(config)}

You are choosing the keyword for today's SEO article on this blog. Candidate keywords harvested from Google autocomplete (i.e. real searches):

${shortlist.map((k) => `- ${k}`).join("\n")}
${
  priorityQueries.length > 0
    ? `
Priority searches from this site's own Google Search Console data. Google already shows the site for these, so a dedicated article has the best chance of ranking. Strongly prefer one of these (you may pick it even though it is not in the list above) unless it would duplicate an existing article:
${priorityQueries.map((q) => `- ${q.query} (${q.reason})`).join("\n")}
`
    : ""
}${learnings ? `\nWhat this site has learned from its real Google data (follow it):\n${learnings}\n` : ""}
Articles already published or waiting for review (do NOT pick a keyword that would duplicate one of these):
${existingTitles.length > 0 ? existingTitles.map((t) => `- ${t}`).join("\n") : "(none yet)"}

Keywords already used:
${usedKeywords.length > 0 ? usedKeywords.map((k) => `- ${k}`).join("\n") : "(none yet)"}

A keyword counts as a duplicate if its search intent substantially overlaps an existing article, even when worded differently (e.g. "read script looking at camera" duplicates "how to read a script on camera without it being obvious"). Two articles answering the same question compete with each other in search and look like mass-produced content. Prefer a topic area that is under-represented in the existing articles, so the blog covers the whole range of seed topics over time. Also skip keywords that one of the site's other pages (listed above) already answers, e.g. a keyword for a free tool the site already has; an article would compete with that page.

Pick the primary keyword that best balances: (a) clear search intent we can satisfy with a genuinely helpful article, (b) realistic chance to rank for a small new blog (prefer specific long-tail over broad head terms), and (c) relevance — readers should plausibly benefit from ${config.app.name}. Then pick 2-4 secondary keywords from the list that fit naturally in the same article: closely related questions the article will answer anyway, not near-duplicates of the primary keyword with one word swapped. Avoid reusing the title pattern of recent articles (e.g. if several start with "How to", use a different shape).`,
      },
    ],
  });
  const parsed = response.parsed_output;
  if (!parsed) {
    throw new Error("Claude returned no keyword ranking");
  }
  return parsed;
}

// Picked in code, not by the model, so consecutive articles really differ in shape.
const ARTICLE_FORMATS = [
  "a step-by-step tutorial with numbered steps",
  "a list of specific, numbered tips, each with a concrete example",
  "a common-mistakes guide: each mistake, why it happens, and the fix",
  "a comparison of the main options or approaches, ending with a clear recommendation for who should pick which",
  "a troubleshooting guide organised as problem → likely cause → fix",
  "a worked example that follows one realistic scenario from start to finish",
  "a plain-English beginner's guide that explains the concepts before the how-to",
  "a checklist or cheat sheet with short explanations under each item",
];

const LENGTHS = ["900-1300", "1200-1700", "1600-2200"];

// Phrases that make text read as machine-written. Used in the prompt and checked after generation.
export const AI_TELL_PHRASES = [
  "delve",
  "dive in",
  "dive into",
  "let's dive",
  "in today's",
  "fast-paced",
  "ever-evolving",
  "game-changer",
  "game changer",
  "unlock",
  "elevate",
  "seamless",
  "seamlessly",
  "leverage",
  "robust",
  "navigate the",
  "landscape",
  "realm",
  "tapestry",
  "embark",
  "journey",
  "harness",
  "supercharge",
  "here's the thing",
  "the truth is",
  "let's be honest",
  "it's worth noting",
  "in conclusion",
  "at the end of the day",
  "whether you're a",
  "look no further",
  "the secret sauce",
  "heavy lifting",
];

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

/** Returns human-readable warnings about AI-sounding patterns, for the PR reviewer. */
export function lintArticle(body: string, keywords: string[] = []): string[] {
  const warnings: string[] = [];
  const lower = body.toLowerCase();
  for (const phrase of AI_TELL_PHRASES) {
    const re = new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g");
    const hits = lower.match(re)?.length ?? 0;
    if (hits > 0) warnings.push(`"${phrase}" ×${hits}`);
  }
  const emDashes = body.match(/—/g)?.length ?? 0;
  if (emDashes > 2) warnings.push(`${emDashes} em dashes`);
  const notXButY = body.match(/\bisn't [^.]{1,60}\. It's\b|\bisn't about [^.]{1,60}\. It's about\b/g)?.length ?? 0;
  if (notXButY > 0) warnings.push(`"isn't X. It's Y" construction ×${notXButY}`);
  // Exact-match keyword repeats are what make an article read as stuffed.
  keywords.forEach((keyword, i) => {
    const re = new RegExp(`\\b${keyword.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g");
    const hits = lower.match(re)?.length ?? 0;
    const limit = i === 0 ? 2 : 1;
    if (hits > limit) warnings.push(`keyword "${keyword}" ×${hits} (aim for ≤${limit})`);
  });
  const searchFor = lower.match(/\b(?:people|you|they) (?:search|google|look up)(?:es|ed|ing)? for\b/g)?.length ?? 0;
  if (searchFor > 0) warnings.push(`"people search for…" ×${searchFor}`);
  return warnings;
}

export type ArticleStyle = { format: string; length: string; includeFaq: boolean };

export function pickArticleStyle(): ArticleStyle {
  return {
    format: pick(ARTICLE_FORMATS),
    length: pick(LENGTHS),
    includeFaq: Math.random() < 0.4,
  };
}

export async function writeArticle(
  config: SeoConfig,
  ranking: Ranking,
  existingTitles: string[],
  recentOpenings: string[],
  style: ArticleStyle,
  learnings = "",
): Promise<string> {
  const stream = client.messages.stream({
    model: MODEL,
    max_tokens: 64000,
    thinking: { type: "adaptive" },
    messages: [
      {
        role: "user",
        content: `${appContext(config)}

Write today's blog article.

Title (already decided, do not repeat it in the body): ${ranking.proposedTitle}
Primary keyword: ${ranking.primaryKeyword}
Secondary keywords to weave in naturally: ${ranking.secondaryKeywords.join(", ")}

Tone: ${config.seo.tone}

${learnings ? `What this site has learned from its real Google data. Apply what is relevant to this article:\n${learnings}\n\n` : ""}Format: write this as ${style.format}. Let the format drive the structure; do not fall back to a generic intro → sections → conclusion template.

Requirements:
- ${style.length} words of genuinely useful, specific content that fully satisfies the search intent behind the primary keyword. Stop when the reader has what they need. No filler, no paragraphs restating the obvious, no closing summary that repeats the article.
- Output ONLY the markdown body: start directly with the opening paragraph. No frontmatter, no top-level "# " heading (the site renders the title separately).
- Open by answering the searcher's question directly in the first two or three sentences. No scene-setting hook, no rhetorical question.
- Structure with "## " sections (and "### " where helpful). Use lists, examples and concrete numbers where they help, but not every section needs a list.
- Keywords: treat them as the questions the reader typed, not phrases to repeat. The title and meta description already carry the primary keyword, and Google understands synonyms and related wording.
  - Use the exact primary keyword once in the opening paragraph, phrased the way a person would say it, and at most once more in the body. Otherwise refer to the topic naturally ("it", "the app", "a prompter", "your script").
  - A heading only contains a keyword if it is the heading you would write anyway. Never bolt a keyword onto a heading.
  - Secondary keywords: answer the question each one represents. Use the exact wording at most once, and only where it reads naturally; skip it if it doesn't fit.
  - Never write a sentence whose job is to hold a keyword: no "people searching for X", "this is the best X for Y" tacked onto a point about something else, no keyword strings a speaker wouldn't say ("a teleprompter for recording YouTube videos"), no keyword-shaped noun phrases used as if they were a product category.
  - Test: read each sentence that contains a keyword aloud. If a creator wouldn't say it that way to a friend, rewrite it.
- Mention ${config.app.name} (${config.app.url}) where genuinely relevant — at most twice, as a helpful suggestion, not an ad. Link it with markdown.
${
  config.seo.internalLinks.length > 0
    ? `- Link to 1-3 of these pages on this site where they genuinely help the reader at that point (relative URL, each page at most once, anchor text that is a natural part of the sentence, never "click here"):\n${config.seo.internalLinks.map((l) => `  - [${l.title}](${l.url}): ${l.description}`).join("\n")}\n`
    : ""
}
- Do not fabricate statistics, studies, or quotes. It's fine to give practical estimates clearly framed as such.
- Do not invent personal experience or credentials ("I've recorded hundreds of videos", "I've coached people", "in my years of…"). Write as ${config.app.name} ("we") only about things that are true: that we build these apps. Show expertise through specific, correct detail instead.
- Include at least one thing a generic article on this topic would not: a specific setting, a number, a worked example, a sample script, or a non-obvious trade-off.
- Write like a person, not a language model:
  - Never use these words or phrases: ${AI_TELL_PHRASES.join(", ")}.
  - At most two em dashes in the whole article. Use commas, full stops or brackets instead.
  - No "It isn't X. It's Y." / "This isn't about X, it's about Y." reframes.
  - Don't bold the first words of every bullet. Vary sentence length; some short, some long.
  - No motivational sign-off.
- Do not cover the same ground as these existing articles: ${existingTitles.join("; ") || "(none)"}
${recentOpenings.length > 0 ? `- Recent articles opened like this. Open differently (different first word, different structure):\n${recentOpenings.map((o) => `  - "${o}"`).join("\n")}\n` : ""}- ${style.includeFaq ? 'End with a short FAQ section ("## FAQ") answering 2-3 related questions people also ask. Each question as a "### " heading.' : "Do not add an FAQ section."}`,
      },
    ],
  });
  const message = await stream.finalMessage();
  const body = message.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("")
    .trim();
  if (body.length < 500) {
    throw new Error(
      `Generated article suspiciously short (${body.length} chars) — stop_reason: ${message.stop_reason}`,
    );
  }
  return body;
}
