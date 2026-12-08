import { emptyProfile, type Profile } from "./types";

const SECTION_NAMES: Record<string, keyof Pick<Profile, "summary" | "experience" | "projects" | "education"> | "skills"> = {
  summary: "summary",
  "professional summary": "summary",
  "technical skills": "skills",
  skills: "skills",
  "core competencies": "skills",
  experience: "experience",
  "work experience": "experience",
  "professional experience": "experience",
  education: "education",
  projects: "projects",
  "selected projects": "projects",
};

const ROLE_ACRONYMS = new Set(["qa", "sql", "api", "ui", "ux", "js", "ts", "aws", "ci", "cd", "os"]);

export function profileFromResumeText(text: string): Profile {
  const lines = mergeWrappedLines(cleanLines(text));
  const firstSection = lines.findIndex((line) => sectionName(line));
  const header = firstSection === -1 ? lines : lines.slice(0, firstSection);
  const sections = firstSection === -1 ? new Map<string, string[]>() : collectSections(lines.slice(firstSection));
  const contactLine = header.find((line) => /@|\b(mobile|email|phone|tel)\b/i.test(line)) ?? "";
  const contact = parseContact(contactLine);
  const titleLine = header.find((line) => line !== header[0] && line !== contactLine && sectionName(line) === null);

  const profile: Profile = {
    ...emptyProfile,
    fullName: header[0] && !/@/.test(header[0]) ? header[0] : "",
    targetTitle: titleLine ? roleTitle(titleLine) : "",
    location: contact.location,
    email: contact.email,
    phone: contact.phone,
    links: findLinks(text),
    summary: bodyText(sections.get("summary") ?? []),
    skills: skillsFrom(sections.get("skills") ?? []),
    experience: bodyText(sections.get("experience") ?? []),
    projects: bodyText(sections.get("projects") ?? []),
    education: bodyText(sections.get("education") ?? []),
  };
  return profile;
}

export function profileHasContent(profile: Profile): boolean {
  return Boolean(
    profile.fullName.trim() ||
      profile.summary.trim() ||
      profile.experience.trim() ||
      profile.education.trim() ||
      profile.skills.length,
  );
}

function cleanLines(text: string): string[] {
  return text
    .replaceAll("\u00a0", " ")
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line) => line && !/^--\s*\d+\s+of\s+\d+\s*--$/i.test(line))
    .filter((line) => !/^references available upon request\.?$/i.test(line));
}

function mergeWrappedLines(lines: string[]): string[] {
  const merged: string[] = [];
  for (const line of lines) {
    if (merged.length === 0 || isStructural(line)) merged.push(line);
    else merged[merged.length - 1] += ` ${line}`;
  }
  return merged;
}

function isStructural(line: string): boolean {
  if (sectionName(line)) return true;
  if (/^[•●▪]/.test(line) || /^[-*]\s+\S/.test(line)) return true;
  if (/^\d{1,2}\/\d{4}\b/.test(line)) return true;
  if (/^(master|bachelor|ph\.?d|associate|b\.s|m\.s|b\.a|m\.a)\b/i.test(line)) return true;
  if (/^[A-Z][^:]{0,40}:\s+\S/.test(line)) return true;
  if (line === line.toUpperCase() && /[A-Z]/.test(line) && line.length < 60) return true;
  if (/@|\|/.test(line) || /\b(email|mobile|phone|tel)\b/i.test(line)) return true;
  return false;
}

function sectionName(line: string): string | null {
  const key = line.replace(/:$/, "").replace(/\s+/g, " ").trim().toLowerCase();
  return SECTION_NAMES[key] ?? null;
}

function collectSections(lines: string[]): Map<string, string[]> {
  const sections = new Map<string, string[]>();
  let current: string | null = null;
  for (const line of lines) {
    const name = sectionName(line);
    if (name) {
      current = name;
      if (!sections.has(name)) sections.set(name, []);
      continue;
    }
    if (current) sections.get(current)?.push(line);
  }
  return sections;
}

function bodyText(lines: string[]): string {
  return lines
    .map((line) => line.replace(/^[•●▪]\s*/, "• ").replace(/^[-*]\s+/, "• "))
    .join("\n")
    .trim();
}

function skillsFrom(lines: string[]): string[] {
  const skills: string[] = [];
  for (const line of lines) {
    const bare = line.replace(/^[•●▪]\s*/, "").replace(/^[-*]\s+/, "");
    const colon = bare.match(/^[^:]{2,40}:\s+(.+)$/);
    const values = (colon ? colon[1] : bare).split(",");
    for (const value of values) {
      const skill = value.trim();
      if (skill.length < 2 || skill.length > 40) continue;
      skills.push(skill);
    }
  }
  const seen = new Set<string>();
  return skills.filter((skill) => {
    const key = skill.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function parseContact(line: string): { location: string; email: string; phone: string } {
  const email = line.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ?? "";
  const phone = line.match(/\(?\d{3}\)?[\s.-]*\d{3}[\s.-]*\d{4}/)?.[0].replace(/\s+/g, " ").trim() ?? "";
  const location = line
    .split("|")
    .map((part) => part.trim())
    .filter((part) => part && !part.includes("@") && !/\b(mobile|email|e-mail|phone|tel)\b/i.test(part))
    .join(", ");
  return { location, email, phone };
}

function findLinks(text: string): string {
  const found = new Set<string>();
  for (const match of text.matchAll(/https?:\/\/[^\s)]+/gi)) found.add(match[0].replace(/[.,]$/, ""));
  for (const match of text.matchAll(/(?:linkedin\.com\/in\/|github\.com\/)[A-Za-z0-9_-]+/gi)) {
    const value = match[0];
    if (![...found].some((link) => link.includes(value))) found.add(`https://${value}`);
  }
  return [...found].join(", ");
}

function roleTitle(line: string): string {
  const trimmed = line.trim();
  if (trimmed !== trimmed.toUpperCase()) return trimmed;
  return trimmed
    .toLowerCase()
    .split(/\s+/)
    .map((word) => (ROLE_ACRONYMS.has(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
}
