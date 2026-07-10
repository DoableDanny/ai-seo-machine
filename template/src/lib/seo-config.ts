import fs from "fs";
import { join } from "path";

export type SeoConfig = {
  enabled?: boolean;
  app: {
    name: string;
    description: string;
    url: string;
  };
  site: {
    title: string;
    tagline: string;
    url: string;
  };
  author: {
    name: string;
    picture: string;
  };
  seo: {
    seedTopics: string[];
    tone: string;
    language: string;
    postsDir: string;
    defaultCoverImage: string;
  };
};

export const seoConfig: SeoConfig = JSON.parse(
  fs.readFileSync(join(process.cwd(), "seo.config.json"), "utf8"),
);
