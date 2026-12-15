import { emptyProfile, STATUSES, type Application, type Profile, type Status } from "./types";

const PROFILE_KEY = "job-apply.profile.v1";
const APPS_KEY = "job-apply.applications.v1";

const STATUS_IDS = new Set<string>(STATUSES.map((status) => status.id));
const PROFILE_FIELDS = [
  "fullName",
  "targetTitle",
  "location",
  "email",
  "phone",
  "links",
  "summary",
  "experience",
  "projects",
  "education",
] as const;

export type ResumeBackup = {
  id: string;
  fileName: string;
  data: string;
};

export type Backup = {
  version: 1;
  profile: Profile;
  applications: Application[];
  resumes: ResumeBackup[];
};

export function loadProfile(): Profile {
  return sanitizeProfile(readJson(PROFILE_KEY));
}

export function saveProfile(profile: Profile): void {
  writeJson(PROFILE_KEY, profile);
}

export function loadApplications(): Application[] {
  const value = readJson(APPS_KEY);
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const application = sanitizeApplication(item);
    return application ? [application] : [];
  });
}

export function saveApplications(applications: Application[]): void {
  writeJson(APPS_KEY, applications);
}

export function exportData(profile: Profile, applications: Application[], resumes: ResumeBackup[] = []): Backup {
  return { version: 1, profile, applications, resumes };
}

export function importData(value: unknown): Backup | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<Backup>;
  if (raw.version !== 1) return null;
  return {
    version: 1,
    profile: sanitizeProfile(raw.profile),
    applications: Array.isArray(raw.applications)
      ? raw.applications.flatMap((item) => {
          const application = sanitizeApplication(item);
          return application ? [application] : [];
        })
      : [],
    resumes: sanitizeResumes(raw.resumes),
  };
}

function sanitizeProfile(value: unknown): Profile {
  const raw = value && typeof value === "object" ? (value as Partial<Profile>) : {};
  const profile: Profile = { ...emptyProfile, skills: [] };
  for (const field of PROFILE_FIELDS) {
    profile[field] = typeof raw[field] === "string" ? raw[field] : "";
  }
  profile.skills = Array.isArray(raw.skills) ? raw.skills.filter((skill) => typeof skill === "string") : [];
  return profile;
}

function sanitizeApplication(value: unknown): Application | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<Application>;
  if (typeof raw.id !== "string" || !raw.id) return null;
  const status: Status = typeof raw.status === "string" && STATUS_IDS.has(raw.status) ? (raw.status as Status) : "draft";
  return {
    id: raw.id,
    company: typeof raw.company === "string" ? raw.company : "",
    role: typeof raw.role === "string" ? raw.role : "",
    url: typeof raw.url === "string" ? raw.url : "",
    salary: typeof raw.salary === "string" ? raw.salary : "",
    status,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
    score: typeof raw.score === "number" ? raw.score : null,
    tailoredScore: typeof raw.tailoredScore === "number" ? raw.tailoredScore : null,
    aiScore: typeof raw.aiScore === "number" ? raw.aiScore : null,
    notes: typeof raw.notes === "string" ? raw.notes : "",
    headline: typeof raw.headline === "string" ? raw.headline : "",
    resumeName: typeof raw.resumeName === "string" ? raw.resumeName : "",
  };
}

function sanitizeResumes(value: unknown): ResumeBackup[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const raw = item as Partial<ResumeBackup>;
    if (typeof raw.id !== "string" || !raw.id) return [];
    if (typeof raw.fileName !== "string" || !raw.fileName) return [];
    if (typeof raw.data !== "string" || !raw.data) return [];
    return [{ id: raw.id, fileName: raw.fileName, data: raw.data }];
  });
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}
