import type { Analysis, Profile } from "./types";

export function tailoredHeadline(profile: Profile, analysis: Analysis): string {
  const role = profile.targetTitle.trim() || "QA Automation Engineer";
  const matched = unique(analysis.required.flatMap((group) => (group.matchedLabel ? [group.matchedLabel] : [])));
  if (matched.length === 0) return role;
  return `${role} with hands-on experience in ${formatList(matched.slice(0, 6))}.`;
}

export function resumeText(profile: Profile, analysis: Analysis): string {
  const name = profile.fullName.trim() || "Your Name";
  const contact = [profile.targetTitle, profile.location, profile.email, profile.phone]
    .map((part) => part.trim())
    .filter(Boolean);
  const heading = [name, contact.join(" | "), profile.links.trim()].filter(Boolean).join("\n");
  const blocks = [heading, `SUMMARY\n${[tailoredHeadline(profile, analysis), profile.summary.trim()].filter(Boolean).join("\n")}`];
  const skills = orderedSkills(profile, analysis);
  if (skills.length) blocks.push(`SKILLS\n${skills.join(", ")}`);
  pushBlock(blocks, "EXPERIENCE", profile.experience);
  pushBlock(blocks, "PROJECTS", profile.projects);
  pushBlock(blocks, "EDUCATION", profile.education);
  return `${blocks.join("\n\n")}\n`;
}

export function coverLetter(profile: Profile, analysis: Analysis, company: string, role: string): string {
  const roleName = role.trim() || profile.targetTitle.trim() || "QA Automation Engineer";
  const where = company.trim() ? ` at ${company.trim()}` : "";
  const matched = unique(analysis.required.flatMap((group) => (group.matchedLabel ? [group.matchedLabel] : [])));
  const skillsLine = matched.length
    ? `The requirements I already cover: ${formatList(matched)}.`
    : "I can walk through which parts of the stack I have used and which I have not.";
  const summary = profile.summary.trim() || tailoredHeadline(profile, analysis);
  const name = profile.fullName.trim() || "Your Name";

  return [
    "Hello,",
    "",
    `I am applying for the ${roleName} role${where}. ${skillsLine}`,
    "",
    summary,
    "",
    "I can walk through the checks I automated, the test data, and how the suite runs in CI.",
    "",
    "Best regards,",
    name,
    "",
  ].join("\n");
}

function orderedSkills(profile: Profile, analysis: Analysis): string[] {
  const labels = unique(analysis.required.flatMap((group) => (group.matchedLabel ? [group.matchedLabel] : [])));
  const seen = new Set(labels.map((label) => label.toLowerCase()));
  for (const skill of profile.skills) {
    const trimmed = skill.trim();
    if (trimmed.length < 2 || seen.has(trimmed.toLowerCase())) continue;
    seen.add(trimmed.toLowerCase());
    labels.push(trimmed);
  }
  return labels;
}

function pushBlock(blocks: string[], title: string, body: string): void {
  const trimmed = body.trim();
  if (trimmed) blocks.push(`${title}\n${trimmed}`);
}

function formatList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

function unique(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    if (seen.has(item)) continue;
    seen.add(item);
    result.push(item);
  }
  return result;
}
