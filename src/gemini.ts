import { catalogMentions } from "./ats";
import type { Profile } from "./types";

export const GEMINI_MODELS = ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"] as const;
export type GeminiModel = (typeof GEMINI_MODELS)[number];
export const GEMINI_MODEL: GeminiModel = "gemini-3.8-flash";
const KEY_STORAGE = "job-apply.gemini-key.v1";
const THINKING_STORAGE = "job-apply.gemini-thinking.v1";
const MODEL_STORAGE = "job-apply.gemini-model.v1";

export type ThinkingLevel = "low" | "medium" | "high";

function modelUrl(model: GeminiModel): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}`;
}

export class TailorError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TailorError";
  }
}

export type TailorDraft = {
  profile: Profile;
  addedSkills: string[];
};

export type AtsReview = {
  score: number;
  matched: string[];
  missing: string[];
  phrasing: string[];
};

type JobFacts = {
  company: string;
  role: string;
  description: string;
};

export function loadGeminiKey(): string {
  try {
    return localStorage.getItem(KEY_STORAGE) ?? "";
  } catch {
    return "";
  }
}

export function saveGeminiKey(key: string): void {
  localStorage.setItem(KEY_STORAGE, key.trim());
}

export function removeGeminiKey(): void {
  localStorage.removeItem(KEY_STORAGE);
}

const MODEL_LABELS: Record<GeminiModel, string> = {
  "gemini-4-hydrogen": "4 Hydrogen",
  "gemini-3.8-flash": "3.8 Flash",
  "gemini-3.6-flash": "3.6 Flash",
  "gemini-3.5-flash-lite": "3.5 Lite",
};

const THINKING_LABELS: Record<ThinkingLevel, string> = {
  low: "Fast",
  medium: "Balanced",
  high: "Detailed",
};

export function geminiModel(value: string | null): GeminiModel {
  return (GEMINI_MODELS as readonly string[]).includes(value ?? "") ? (value as GeminiModel) : GEMINI_MODEL;
}

export function geminiModelLabel(model: GeminiModel): string {
  return MODEL_LABELS[model];
}

export function thinkingLabel(level: ThinkingLevel): string {
  return THINKING_LABELS[level];
}

export function loadGeminiModel(): GeminiModel {
  try {
    return geminiModel(localStorage.getItem(MODEL_STORAGE));
  } catch {
    return GEMINI_MODEL;
  }
}

export function saveGeminiModel(model: GeminiModel): void {
  localStorage.setItem(MODEL_STORAGE, model);
}

export async function testGeminiKey(apiKey: string, fetchImpl: typeof fetch = fetch, model: GeminiModel = GEMINI_MODEL): Promise<void> {
  const key = apiKey.trim();
  if (!key) throw new TailorError("Paste a Gemini API key first.");
  let response: Response;
  try {
    response = await fetchImpl(modelUrl(geminiModel(model)), { headers: { "x-goog-api-key": key } });
  } catch {
    throw new TailorError("The browser could not reach Gemini.");
  }
  if (response.ok) return;
  const body: unknown = await response.json().catch(() => null);
  throw new TailorError(geminiFailure(response.status, body));
}

export function thinkingLevel(value: string | null): ThinkingLevel {
  if (value === "low" || value === "medium" || value === "high") return value;
  return "low";
}

export function loadThinkingLevel(): ThinkingLevel {
  try {
    return thinkingLevel(localStorage.getItem(THINKING_STORAGE));
  } catch {
    return "low";
  }
}

export function saveThinkingLevel(level: ThinkingLevel): void {
  localStorage.setItem(THINKING_STORAGE, level);
}

export function tailorPrompt(profile: Profile, job: JobFacts): string {
  const facts = resumeFacts(profile);
  return [
    "Rewrite this QA resume so it speaks to one job. Use only facts already written below.",
    "Do not add employers, dates, schools, tools, programming languages, or years.",
    "Keep every employment date exactly as written, including MM/YYYY.",
    "Keep every employer name.",
    "Rewrite the summary and the experience bullets so true experience uses the job's wording.",
    "Leave out any requirement the profile does not already show.",
    "Keep bullet lines starting with \"- \".",
    "Return JSON with summary and experience only.",
    "",
    `Profile JSON:\n${JSON.stringify(facts)}`,
    "",
    `Company: ${job.company.trim() || "Unknown"}`,
    `Role: ${job.role.trim() || facts.targetTitle || "QA Engineer"}`,
    `Job description:\n${job.description.trim().slice(0, 20000)}`,
  ].join("\n");
}

export function reviewPrompt(profile: Profile, job: JobFacts): string {
  const facts = resumeFacts(profile);
  return [
    "Read this resume against one job and judge an ATS screen.",
    "Use only facts already written below. Do not assume tools, languages, employers, or years that are not written.",
    "Score from 0 to 100 for how much of the job's required wording is already present in the resume text.",
    "matched: short phrases from the job that the resume already covers.",
    "missing: required items the resume does not show. Leave out nice-to-have items.",
    "phrasing: short notes about wording already in the resume that an ATS can miss, such as an acronym with no spelled-out name.",
    "Do not suggest adding a skill, tool, or employer the resume does not already show.",
    "Return JSON with score, matched, missing, and phrasing.",
    "",
    `Resume JSON:\n${JSON.stringify(facts)}`,
    "",
    `Company: ${job.company.trim() || "Unknown"}`,
    `Role: ${job.role.trim() || facts.targetTitle || "QA Engineer"}`,
    `Job description:\n${job.description.trim().slice(0, 20000)}`,
  ].join("\n");
}

export async function tailorResume(
  profile: Profile,
  job: JobFacts,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  thinking: ThinkingLevel = "low",
  model: GeminiModel = GEMINI_MODEL,
): Promise<TailorDraft> {
  if (!job.description.trim()) throw new TailorError("Paste the job description first.");
  const text = await generateJson(
    apiKey,
    tailorPrompt(profile, job),
    {
      type: "OBJECT",
      properties: {
        summary: { type: "STRING" },
        experience: { type: "STRING" },
      },
      required: ["summary", "experience"],
    },
    0.2,
    8192,
    thinking,
    fetchImpl,
    "Gemini returned an empty resume.",
    model,
  );
  return draftFromModel(profile, text);
}

export async function reviewResume(
  profile: Profile,
  job: JobFacts,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  thinking: ThinkingLevel = "low",
  model: GeminiModel = GEMINI_MODEL,
): Promise<AtsReview> {
  if (!job.description.trim()) throw new TailorError("Paste the job description first.");
  const text = await generateJson(
    apiKey,
    reviewPrompt(profile, job),
    {
      type: "OBJECT",
      properties: {
        score: { type: "INTEGER" },
        matched: { type: "ARRAY", items: { type: "STRING" } },
        missing: { type: "ARRAY", items: { type: "STRING" } },
        phrasing: { type: "ARRAY", items: { type: "STRING" } },
      },
      required: ["score", "matched", "missing", "phrasing"],
    },
    0,
    8192,
    thinking,
    fetchImpl,
    "Gemini returned an empty review.",
    model,
  );
  return reviewFromModel(text);
}

export function reviewFromModel(raw: string): AtsReview {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) throw new TailorError("Gemini returned an unreadable review.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    throw new TailorError("Gemini returned an unreadable review.");
  }
  if (!parsed || typeof parsed !== "object") throw new TailorError("Gemini returned an unreadable review.");
  const record = parsed as { score?: unknown; matched?: unknown; missing?: unknown; phrasing?: unknown };
  return {
    score: reviewScore(record.score),
    matched: reviewNotes(record.matched),
    missing: reviewNotes(record.missing),
    phrasing: reviewNotes(record.phrasing),
  };
}

export function draftFromModel(profile: Profile, raw: string): TailorDraft {
  const parsed = readTailorJson(raw);
  if (!parsed.summary || !parsed.experience) throw new TailorError("Gemini returned an empty resume.");
  assertDatesKept(profile.experience, parsed.experience);
  const next: Profile = { ...profile, summary: parsed.summary, experience: parsed.experience };
  const known = new Set(catalogMentions(profileFacts(profile)).map((label) => label.toLowerCase()));
  const addedSkills = catalogMentions(`${parsed.summary}\n${parsed.experience}`).filter(
    (label) => !known.has(label.toLowerCase()),
  );
  return { profile: next, addedSkills };
}

export function approveAddedSkills(draft: TailorDraft, approved: readonly string[]): TailorDraft {
  const allowed = new Set(approved.map((skill) => skill.toLowerCase()));
  const included = draft.addedSkills.filter((skill) => allowed.has(skill.toLowerCase()));
  const pending = draft.addedSkills.filter((skill) => !allowed.has(skill.toLowerCase()));
  return { profile: profileWithSkills(draft.profile, included), addedSkills: pending };
}

function profileWithSkills(profile: Profile, skills: readonly string[]): Profile {
  const existing = new Set(profile.skills.map((skill) => skill.toLowerCase()));
  const extra = skills.filter((skill) => skill.trim() && !existing.has(skill.toLowerCase()));
  if (extra.length === 0) return profile;
  return { ...profile, skills: [...profile.skills, ...extra] };
}

export function readTailorJson(raw: string): { summary: string; experience: string } {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) throw new TailorError("Gemini returned an unreadable resume.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    throw new TailorError("Gemini returned an unreadable resume.");
  }
  if (!parsed || typeof parsed !== "object") throw new TailorError("Gemini returned an unreadable resume.");
  const record = parsed as { summary?: unknown; experience?: unknown };
  if (typeof record.summary !== "string" || typeof record.experience !== "string") {
    throw new TailorError("Gemini returned an unreadable resume.");
  }
  return { summary: record.summary.trim(), experience: record.experience.trim() };
}

async function generateJson(
  apiKey: string,
  prompt: string,
  schema: object,
  temperature: number,
  maxOutputTokens: number,
  thinking: ThinkingLevel,
  fetchImpl: typeof fetch,
  emptyMessage: string,
  model: GeminiModel,
): Promise<string> {
  const key = apiKey.trim();
  if (!key) throw new TailorError("Paste a Gemini API key first.");

  let response: Response;
  try {
    response = await fetchImpl(`${modelUrl(geminiModel(model))}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": key,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature,
          maxOutputTokens,
          responseMimeType: "application/json",
          responseSchema: schema,
          thinkingConfig: { thinkingLevel: thinking },
        },
      }),
    });
  } catch {
    throw new TailorError("The browser could not reach Gemini.");
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new TailorError(geminiFailure(response.status, body));
  return textFromGemini(body, emptyMessage);
}

function textFromGemini(body: unknown, emptyMessage: string): string {
  if (!body || typeof body !== "object") throw new TailorError("Gemini returned an unreadable response.");
  const parts = (body as { candidates?: { content?: { parts?: { text?: string }[] } }[] }).candidates?.[0]?.content?.parts ?? [];
  const text = parts.map((part) => part.text ?? "").join("").trim();
  if (!text) throw new TailorError(emptyMessage);
  return text;
}

function reviewScore(value: unknown): number {
  const score = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  if (!Number.isFinite(score)) throw new TailorError("Gemini returned an unreadable review.");
  return Math.min(100, Math.max(0, Math.round(score)));
}

function reviewNotes(value: unknown): string[] {
  if (!Array.isArray(value)) throw new TailorError("Gemini returned an unreadable review.");
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .slice(0, 8)
    .map((item) => (item.length > 160 ? `${item.slice(0, 159)}…` : item));
}

function geminiFailure(status: number, body: unknown): string {
  const message =
    body && typeof body === "object" && "error" in body && typeof (body as { error?: { message?: string } }).error?.message === "string"
      ? (body as { error: { message: string } }).error.message
      : "";
  if (status === 429) return "The free Gemini limit is used up for now. Try again later.";
  if (/api key not valid/i.test(message) || status === 401 || status === 403) {
    return "This Gemini key was rejected. Check the key from Google AI Studio.";
  }
  if (status === 404) return "This Gemini model is not available for the free key.";
  return message || `Gemini request failed (${status}).`;
}

function assertDatesKept(original: string, rewritten: string): void {
  const needed = dateCounts(original);
  const got = dateCounts(rewritten);
  for (const [date, count] of needed) {
    if ((got.get(date) ?? 0) < count) {
      throw new TailorError("Gemini changed the employment dates, so this draft was discarded.");
    }
  }
}

function dateCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const match of text.matchAll(/\b\d{1,2}\/\d{4}\b/g)) {
    const date = match[0];
    counts.set(date, (counts.get(date) ?? 0) + 1);
  }
  return counts;
}

function profileFacts(profile: Profile): string {
  return [profile.targetTitle, profile.summary, profile.skills.join("\n"), profile.experience, profile.projects, profile.education].join("\n");
}

function resumeFacts(profile: Profile): {
  targetTitle: string;
  summary: string;
  skills: string[];
  experience: string;
  projects: string;
  education: string;
} {
  return {
    targetTitle: profile.targetTitle.trim(),
    summary: profile.summary.trim(),
    skills: profile.skills,
    experience: profile.experience.trim(),
    projects: profile.projects.trim(),
    education: profile.education.trim(),
  };
}
