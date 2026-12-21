// Files the weekly review writes and the article generator reads. They live in
// the blog's data/ folder next to keywords.json, so each site learns on its own.
import fs from "node:fs";
import path from "node:path";

export type PriorityQuery = { query: string; reason: string };
export type PriorityFile = { updatedAt: string; queries: PriorityQuery[] };

export type HistoryEntry = {
  date: string;
  verdict: string;
  headline: string;
  clicks28d: number;
  impressions28d: number;
  indexedPosts: number;
  totalPosts: number;
  pageViews7d: number | null;
  refreshedSlug: string | null;
};

const dataDir = (siteDir: string) => path.join(siteDir, "data");
const learningsPath = (siteDir: string) => path.join(dataDir(siteDir), "seo-learnings.md");
const priorityPath = (siteDir: string) => path.join(dataDir(siteDir), "seo-priority.json");
const historyPath = (siteDir: string) => path.join(dataDir(siteDir), "seo-history.json");

export function loadLearnings(siteDir: string): string {
  const p = learningsPath(siteDir);
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8").trim() : "";
}

export function saveLearnings(siteDir: string, markdown: string): void {
  fs.mkdirSync(dataDir(siteDir), { recursive: true });
  fs.writeFileSync(learningsPath(siteDir), markdown.trim() + "\n");
}

export function loadPriority(siteDir: string): PriorityQuery[] {
  const p = priorityPath(siteDir);
  if (!fs.existsSync(p)) return [];
  return (JSON.parse(fs.readFileSync(p, "utf8")) as PriorityFile).queries ?? [];
}

export function savePriority(siteDir: string, queries: PriorityQuery[]): void {
  fs.mkdirSync(dataDir(siteDir), { recursive: true });
  const file: PriorityFile = { updatedAt: new Date().toISOString(), queries };
  fs.writeFileSync(priorityPath(siteDir), JSON.stringify(file, null, 2) + "\n");
}

export function loadHistory(siteDir: string): HistoryEntry[] {
  const p = historyPath(siteDir);
  return fs.existsSync(p) ? (JSON.parse(fs.readFileSync(p, "utf8")) as HistoryEntry[]) : [];
}

export function saveHistory(siteDir: string, history: HistoryEntry[]): void {
  fs.mkdirSync(dataDir(siteDir), { recursive: true });
  fs.writeFileSync(historyPath(siteDir), JSON.stringify(history, null, 2) + "\n");
}
