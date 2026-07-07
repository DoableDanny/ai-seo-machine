import fs from "node:fs";
import path from "node:path";

export type KeywordEntry = {
  keyword: string;
  source: string;
  status: "candidate" | "used";
  addedAt: string;
  usedAt?: string;
  usedInPost?: string;
};

export type KeywordStore = {
  keywords: KeywordEntry[];
};

function storePath(siteDir: string): string {
  return path.join(siteDir, "data", "keywords.json");
}

export function loadStore(siteDir: string): KeywordStore {
  const file = storePath(siteDir);
  if (!fs.existsSync(file)) {
    return { keywords: [] };
  }
  return JSON.parse(fs.readFileSync(file, "utf8")) as KeywordStore;
}

export function saveStore(siteDir: string, store: KeywordStore): void {
  const file = storePath(siteDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(store, null, 2) + "\n");
}

const normalize = (kw: string) => kw.trim().toLowerCase();

export function addCandidates(
  store: KeywordStore,
  keywords: string[],
  source: string,
): number {
  const existing = new Set(store.keywords.map((k) => normalize(k.keyword)));
  let added = 0;
  for (const keyword of keywords) {
    const key = normalize(keyword);
    if (!key || existing.has(key)) continue;
    existing.add(key);
    store.keywords.push({
      keyword: keyword.trim(),
      source,
      status: "candidate",
      addedAt: new Date().toISOString(),
    });
    added++;
  }
  return added;
}

export function markUsed(
  store: KeywordStore,
  keyword: string,
  postSlug: string,
): void {
  const entry = store.keywords.find(
    (k) => normalize(k.keyword) === normalize(keyword),
  );
  if (entry) {
    entry.status = "used";
    entry.usedAt = new Date().toISOString();
    entry.usedInPost = postSlug;
  } else {
    store.keywords.push({
      keyword: keyword.trim(),
      source: "claude-ranking",
      status: "used",
      addedAt: new Date().toISOString(),
      usedAt: new Date().toISOString(),
      usedInPost: postSlug,
    });
  }
}
