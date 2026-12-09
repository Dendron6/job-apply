export type AccountName = { label: string; initials: string };

export function accountName(firstName: string, lastName: string): AccountName {
  const first = tidy(firstName);
  const last = tidy(lastName);
  const label = [first, last].filter(Boolean).join(" ");
  const initials = `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
  return { label, initials };
}

export function keepAccountMetadata(
  current: Record<string, unknown> | undefined,
  next: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (nameFromMetadata(next).label) return next;
  if (nameFromMetadata(current).label) return current;
  return next ?? current;
}

export function nameFromMetadata(metadata: Record<string, unknown> | undefined, fallback = ""): AccountName {
  const named = accountName(text(metadata?.first_name), text(metadata?.last_name));
  if (named.label) return named;
  const parts = tidy(fallback).split(" ").filter(Boolean);
  if (parts.length === 0) return named;
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  return { label: parts.join(" "), initials: accountName(parts[0], last).initials };
}

function tidy(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}
