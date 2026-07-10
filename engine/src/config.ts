import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

export const SeoConfigSchema = z.object({
  // Master on/off switch for a blog. Set to false in seo.config.json to pause
  // the daily article run without touching the workflow. Defaults to enabled.
  enabled: z.boolean().default(true),
  app: z.object({
    name: z.string(),
    description: z.string(),
    url: z.string(),
  }),
  site: z.object({
    title: z.string(),
    tagline: z.string(),
    url: z.string(),
  }),
  author: z.object({
    name: z.string(),
    picture: z.string(),
  }),
  seo: z.object({
    seedTopics: z.array(z.string()).min(1),
    tone: z.string(),
    language: z.string().default("en"),
    postsDir: z.string().default("_posts"),
    defaultCoverImage: z.string().default("/assets/blog/default/cover.jpg"),
  }),
});

export type SeoConfig = z.infer<typeof SeoConfigSchema>;

export function loadConfig(siteDir: string): SeoConfig {
  const configPath = path.join(siteDir, "seo.config.json");
  if (!fs.existsSync(configPath)) {
    throw new Error(
      `No seo.config.json found in ${siteDir}. Every blog needs one — see the template in ai-seo-machine.`,
    );
  }
  const raw = JSON.parse(fs.readFileSync(configPath, "utf8"));
  return SeoConfigSchema.parse(raw);
}
