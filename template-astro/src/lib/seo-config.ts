// Single source of truth for site metadata: the same seo.config.json the
// AI SEO Machine reads. Importing it here keeps the blog's title/tagline in
// sync with what the engine uses to write articles.
import config from "../../seo.config.json";

export type SeoConfig = {
  enabled?: boolean;
  app: { name: string; description: string; url: string };
  site: { title: string; tagline: string; url: string };
  author: { name: string; picture: string };
  seo: {
    seedTopics: string[];
    tone: string;
    language: string;
    postsDir: string;
    defaultCoverImage: string;
  };
};

export const seoConfig = config as SeoConfig;
