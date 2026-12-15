import { STATUSES, type Application, type Profile, type Status } from "./types";

const STATUS_IDS = new Set<string>(STATUSES.map((status) => status.id));

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function profileToRow(userId: string, profile: Profile): Record<string, unknown> {
  return {
    id: userId,
    full_name: profile.fullName,
    target_title: profile.targetTitle,
    location: profile.location,
    email: profile.email,
    phone: profile.phone,
    links: profile.links,
    summary: profile.summary,
    skills: profile.skills,
    experience: profile.experience,
    projects: profile.projects,
    education: profile.education,
    updated_at: new Date().toISOString(),
  };
}

export function profileFromRow(row: unknown): Profile {
  const record = row && typeof row === "object" ? (row as Record<string, unknown>) : {};
  return {
    fullName: text(record.full_name),
    targetTitle: text(record.target_title),
    location: text(record.location),
    email: text(record.email),
    phone: text(record.phone),
    links: text(record.links),
    summary: text(record.summary),
    skills: Array.isArray(record.skills) ? record.skills.filter((skill): skill is string => typeof skill === "string") : [],
    experience: text(record.experience),
    projects: text(record.projects),
    education: text(record.education),
  };
}

export function applicationToRow(userId: string, application: Application): Record<string, unknown> {
  return {
    id: application.id,
    user_id: userId,
    company: application.company,
    role: application.role,
    url: application.url,
    salary: application.salary,
    status: application.status,
    created_at: application.createdAt,
    score: application.score,
    tailored_score: application.tailoredScore,
    ai_score: application.aiScore,
    notes: application.notes,
    headline: application.headline,
    resume_name: application.resumeName,
  };
}

export function applicationFromRow(row: unknown): Application | null {
  if (!row || typeof row !== "object") return null;
  const record = row as Record<string, unknown>;
  if (typeof record.id !== "string" || !isUuid(record.id)) return null;
  const status: Status = typeof record.status === "string" && STATUS_IDS.has(record.status) ? (record.status as Status) : "applied";
  return {
    id: record.id,
    company: text(record.company),
    role: text(record.role),
    url: text(record.url),
    salary: text(record.salary),
    status,
    createdAt: text(record.created_at) || new Date().toISOString(),
    score: typeof record.score === "number" ? record.score : null,
    tailoredScore: typeof record.tailored_score === "number" ? record.tailored_score : null,
    aiScore: typeof record.ai_score === "number" ? record.ai_score : null,
    notes: text(record.notes),
    headline: text(record.headline),
    resumeName: text(record.resume_name),
  };
}

export function resumePath(userId: string, applicationId: string): string {
  return `${userId}/${applicationId}.pdf`;
}

export function cloudErrorMessage(error: unknown): string {
  const record = error && typeof error === "object" ? (error as { code?: string; message?: string }) : {};
  if (record.code === "PGRST204" || /could not find the '.*' column/i.test(record.message ?? "")) {
    return "Saved in this browser. Add the new column in the Supabase SQL editor so the account can store it.";
  }
  if (record.code === "PGRST205" || /schema cache|does not exist/i.test(record.message ?? "")) {
    return "The account is connected, but the database tables are not created yet.";
  }
  return record.message || "Could not reach the account.";
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}
