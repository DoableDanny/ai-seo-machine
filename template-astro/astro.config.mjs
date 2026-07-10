// @ts-check
import { defineConfig } from "astro/config";

// Fully static blog — no adapter needed. Set `site` to your blog's public URL
// so canonical/OG URLs and sitemaps resolve correctly.
export default defineConfig({
  site: "https://blog.example.com",
});
