import { STATUSES, type Status } from "./types";

export const ACCENT_STORAGE_KEY = "job-apply.accent.v1";
export const DENSITY_STORAGE_KEY = "job-apply.density.v1";
export const DEFAULT_STATUS_STORAGE_KEY = "job-apply.default-status.v1";

export const ACCENTS = ["indigo", "teal", "violet", "amber", "rose"] as const;
export type Accent = (typeof ACCENTS)[number];
export type Density = "comfortable" | "compact";

export function accentChoice(value: string | null): Accent {
  return (ACCENTS as readonly string[]).includes(value ?? "") ? (value as Accent) : "indigo";
}

export function densityChoice(value: string | null): Density {
  return value === "compact" ? "compact" : "comfortable";
}

export function defaultStatusChoice(value: string | null): Status {
  return STATUSES.some((status) => status.id === value) ? (value as Status) : "applied";
}

export function readPreference(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function storePreference(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* the choice still applies until the page is closed */
  }
}

export function applyAccent(accent: Accent): void {
  if (accent === "indigo") delete document.documentElement.dataset.accent;
  else document.documentElement.dataset.accent = accent;
}

export function applyDensity(density: Density): void {
  if (density === "compact") document.documentElement.dataset.density = "compact";
  else delete document.documentElement.dataset.density;
}
