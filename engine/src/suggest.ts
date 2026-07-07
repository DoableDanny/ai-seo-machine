const SUGGEST_URL = "https://suggestqueries.google.com/complete/search";

/**
 * Google's autocomplete endpoint. client=firefox makes it return plain JSON:
 * [query, [suggestion, ...]]
 */
export async function fetchSuggestions(
  seed: string,
  language: string,
): Promise<string[]> {
  const url = `${SUGGEST_URL}?client=firefox&hl=${encodeURIComponent(language)}&q=${encodeURIComponent(seed)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (ai-seo-machine)" },
  });
  if (!res.ok) {
    throw new Error(`Google Suggest returned ${res.status} for seed "${seed}"`);
  }
  const body = (await res.json()) as unknown;
  if (!Array.isArray(body) || !Array.isArray(body[1])) {
    throw new Error(`Unexpected Google Suggest response shape for seed "${seed}"`);
  }
  return (body[1] as unknown[]).filter((s): s is string => typeof s === "string");
}
