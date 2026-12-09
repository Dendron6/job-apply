import { catalogMentions } from "./ats";
import type { Profile } from "./types";

export const GEMINI_MODEL = "gemini-3.8-flash";
const KEY_STORAGE = "job-apply.gemini-key.v1";
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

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

export function tailorPrompt(profile: Profile, job: JobFacts): string {
  const facts = {
    targetTitle: profile.targetTitle.trim(),
    summary: profile.summary.trim(),
    skills: profile.skills,
    experience: profile.experience.trim(),
    projects: profile.projects.trim(),
    education: profile.education.trim(),
  };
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

export async function tailorResume(profile: Profile, job: JobFacts, apiKey: string, fetchImpl: typeof fetch = fetch): Promise<TailorDraft> {
  const key = apiKey.trim();
  if (!key) throw new TailorError("Paste a Gemini API key first.");
  if (!job.description.trim()) throw new TailorError("Paste the job description first.");

  let response: Response;
  try {
    response = await fetchImpl(ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": key,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: tailorPrompt(profile, job) }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 8192,
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              summary: { type: "STRING" },
              experience: { type: "STRING" },
            },
            required: ["summary", "experience"],
          },
        },
      }),
    });
  } catch {
    throw new TailorError("The browser could not reach Gemini.");
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new TailorError(geminiFailure(response.status, body));
  return draftFromModel(profile, textFromGemini(body));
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

function textFromGemini(body: unknown): string {
  if (!body || typeof body !== "object") throw new TailorError("Gemini returned an unreadable response.");
  const parts = (body as { candidates?: { content?: { parts?: { text?: string }[] } }[] }).candidates?.[0]?.content?.parts ?? [];
  const text = parts.map((part) => part.text ?? "").join("").trim();
  if (!text) throw new TailorError("Gemini returned an empty resume.");
  return text;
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
