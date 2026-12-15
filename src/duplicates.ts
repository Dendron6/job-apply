export function findDuplicateApplications<T extends { company: string; role: string; url: string }>(
  items: readonly T[],
  candidate: { company: string; role: string; url: string },
): T[] {
  const company = nameKey(candidate.company);
  const role = nameKey(candidate.role);
  const url = jobUrl(candidate.url);
  return items.filter((item) => {
    const sameUrl = url !== "" && jobUrl(item.url) === url;
    const samePosting = company !== "" && role !== "" && nameKey(item.company) === company && nameKey(item.role) === role;
    return sameUrl || samePosting;
  });
}

function nameKey(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function jobUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    const path = parsed.pathname.replace(/\/+$/, "") || "/";
    return `${parsed.origin}${path}${parsed.search}`.toLowerCase();
  } catch {
    return trimmed.replace(/\/+$/, "").toLowerCase();
  }
}
