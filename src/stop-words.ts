export const STOP_WORDS_STORAGE_KEY = "job-apply.stop-words.v1";

const MAX_WORDS = 40;
const MAX_LENGTH = 60;

export function normalizeStopWords(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const words: string[] = [];
  for (const raw of values) {
    const word = raw.trim().replace(/\s+/g, " ");
    if (word.length < 2 || word.length > MAX_LENGTH) continue;
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    words.push(word);
    if (words.length >= MAX_WORDS) break;
  }
  return words;
}

export function loadStopWords(): string[] {
  try {
    const raw = localStorage.getItem(STOP_WORDS_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? normalizeStopWords(parsed.filter((item): item is string => typeof item === "string")) : [];
  } catch {
    return [];
  }
}

export function saveStopWords(words: readonly string[]): string[] {
  const next = normalizeStopWords(words);
  try {
    localStorage.setItem(STOP_WORDS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* the list still applies until the page is closed */
  }
  return next;
}

export function matchStopWords(text: string, words: readonly string[]): string[] {
  const list = normalizeStopWords(words);
  const lower = text.toLowerCase();
  const taken: { start: number; end: number }[] = [];
  const found = new Set<string>();
  const sorted = [...list].sort((a, b) => b.length - a.length || a.localeCompare(b));
  for (const word of sorted) {
    const escaped = word.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`(?:^|[^a-z0-9])(${escaped})(?=$|[^a-z0-9])`, "gi");
    for (const match of lower.matchAll(pattern)) {
      const token = match[1];
      if (!token || match.index === undefined) continue;
      const start = match.index + match[0].length - token.length;
      const end = start + token.length;
      if (taken.some((span) => start < span.end && end > span.start)) continue;
      taken.push({ start, end });
      found.add(word.toLowerCase());
    }
  }
  return list.filter((word) => found.has(word.toLowerCase()));
}
