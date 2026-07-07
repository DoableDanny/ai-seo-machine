import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { SeoConfig } from "./config.js";

// Override with SEO_MACHINE_MODEL for cheaper test runs.
const MODEL = process.env.SEO_MACHINE_MODEL ?? "claude-opus-4-8";

const client = new Anthropic();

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

function appContext(config: SeoConfig): string {
  return [
    `App being marketed: ${config.app.name} (${config.app.url})`,
    `What it does: ${config.app.description}`,
    `Blog: ${config.site.title} — ${config.site.tagline}`,
    `Content language: ${config.seo.language}`,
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

Articles already published (do NOT pick a keyword that would duplicate one of these):
${existingTitles.length > 0 ? existingTitles.map((t) => `- ${t}`).join("\n") : "(none yet)"}

Pick the primary keyword that best balances: (a) clear search intent we can satisfy with a genuinely helpful article, (b) realistic chance to rank for a small new blog (prefer specific long-tail over broad head terms), and (c) relevance — readers should plausibly benefit from ${config.app.name}. Then pick 2-4 secondary keywords from the list that fit naturally in the same article.`,
      },
    ],
  });
  const parsed = response.parsed_output;
  if (!parsed) {
    throw new Error("Claude returned no keyword ranking");
  }
  return parsed;
}

export async function writeArticle(
  config: SeoConfig,
  ranking: Ranking,
  existingTitles: string[],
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

Requirements:
- 1200-2000 words of genuinely useful, specific content that fully satisfies the search intent behind the primary keyword. No filler, no fluff paragraphs restating the obvious.
- Output ONLY the markdown body: start directly with the opening paragraph. No frontmatter, no top-level "# " heading (the site renders the title separately).
- Structure with "## " sections (and "### " where helpful). Use lists, examples and concrete numbers where they help.
- Use the primary keyword in the first paragraph and in at least one section heading; use secondary keywords where they fit naturally. Never keyword-stuff.
- Mention ${config.app.name} (${config.app.url}) where genuinely relevant — at most twice, as a helpful suggestion, not an ad. Link it with markdown.
- Do not fabricate statistics, studies, or quotes. It's fine to give practical estimates clearly framed as such.
- Do not duplicate these existing articles: ${existingTitles.join("; ") || "(none)"}
- End with a short FAQ section ("## FAQ") answering 2-3 related questions people also ask.`,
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
