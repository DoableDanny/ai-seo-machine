import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

// The AI SEO Machine writes articles as markdown into _posts/ at the project
// root (path set by seo.config.json → seo.postsDir). We point Astro's content
// loader at that folder so the engine contract stays unchanged: it only ever
// touches _posts/<slug>.md, data/keywords.json and seo.config.json.
//
// The schema matches the frontmatter the engine emits:
//   title, excerpt, coverImage, date, author {name, picture}, ogImage {url}
const blog = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./_posts" }),
  schema: z.object({
    title: z.string(),
    excerpt: z.string(),
    coverImage: z.string(),
    date: z.coerce.date(),
    author: z.object({
      name: z.string(),
      picture: z.string(),
    }),
    ogImage: z.object({ url: z.string() }).optional(),
    // Hide a draft from the index without deleting it.
    preview: z.boolean().optional(),
  }),
});

export const collections = { blog };
