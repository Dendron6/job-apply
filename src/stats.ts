import { STATUSES, type Status } from "./types";

const MOVED = new Set<Status>(["replied", "interview", "offer"]);
const WEEK_LIMIT = 12;

export type StatusCount = { id: Status; label: string; count: number };
export type WeekCount = { label: string; count: number };
export type ScoreAverage = { id: Status; label: string; original: number | null; tailored: number | null };

export function statusCounts(items: readonly { status: Status }[]): StatusCount[] {
  return STATUSES.map((status) => ({
    id: status.id,
    label: status.label,
    count: items.filter((item) => item.status === status.id).length,
  }));
}

export function weeklyCounts(items: readonly { createdAt: string }[], now = new Date()): WeekCount[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const parsed = new Date(item.createdAt);
    if (Number.isNaN(parsed.getTime())) continue;
    const key = weekKey(weekStart(parsed));
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const end = weekStart(now);
  let start = end;
  for (const key of counts.keys()) {
    const date = parseWeekKey(key);
    if (date < start) start = date;
  }
  const weeks: WeekCount[] = [];
  for (let cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 7)) {
    weeks.push({
      label: cursor.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      count: counts.get(weekKey(cursor)) ?? 0,
    });
  }
  return weeks.slice(-WEEK_LIMIT);
}

export function responseSplit(items: readonly { status: Status }[]): { sent: number; moved: number } {
  const sent = items.filter((item) => item.status !== "draft");
  return {
    sent: sent.length,
    moved: sent.filter((item) => MOVED.has(item.status)).length,
  };
}

export function scoreAverages(
  items: readonly { status: Status; score: number | null; tailoredScore: number | null }[],
): ScoreAverage[] {
  return STATUSES.flatMap((status) => {
    const group = items.filter((item) => item.status === status.id);
    const original = average(group.map((item) => item.score));
    const tailored = average(group.map((item) => item.tailoredScore));
    if (original === null && tailored === null) return [];
    return [{ id: status.id, label: status.label, original, tailored }];
  });
}

export type SalaryBar = { label: string; min: number; max: number; text: string };
export type SalaryChart = {
  currency: string;
  median: number | null;
  bars: SalaryBar[];
  parsed: number;
  skipped: number;
  hourly: number;
};

const SALARY_LIMIT = 12;
const HOURS_A_YEAR = 2080;

export function salaryChart(
  items: readonly { company: string; role: string; salary: string; createdAt: string }[],
): SalaryChart {
  const parsed = items.flatMap((item) => {
    const range = parseSalaryRange(item.salary);
    if (!range) return [];
    const label = [item.company.trim(), item.role.trim()].filter(Boolean).join(" · ") || "Job";
    return [{ ...range, label, createdAt: item.createdAt }];
  });
  const currencies = new Map<string, number>();
  for (const range of parsed) currencies.set(range.currency, (currencies.get(range.currency) ?? 0) + 1);
  const currency = [...currencies.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? "";
  const chosen = parsed.filter((range) => range.currency === currency);
  const recent = [...chosen].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, SALARY_LIMIT);
  const bars = recent
    .sort((a, b) => b.max + b.min - (a.max + a.min))
    .map((range) => ({
      label: range.label,
      min: range.min,
      max: range.max,
      text: `${formatSalaryAmount(range.min, currency)} – ${formatSalaryAmount(range.max, currency)}`,
    }));
  const midpoints = chosen.map((range) => (range.min + range.max) / 2).sort((a, b) => a - b);
  const median = midpoints.length === 0 ? null : midpoints.length % 2 === 1
    ? midpoints[(midpoints.length - 1) / 2] ?? null
    : ((midpoints[midpoints.length / 2 - 1] ?? 0) + (midpoints[midpoints.length / 2] ?? 0)) / 2;
  return {
    currency,
    median,
    bars,
    parsed: chosen.length,
    skipped: parsed.length - chosen.length,
    hourly: chosen.filter((range) => range.hourly).length,
  };
}

export function formatSalaryAmount(value: number, currency: string): string {
  const amount = Math.round(value).toLocaleString("en-US");
  if (currency === "USD") return `$${amount}`;
  if (currency === "GBP") return `£${amount}`;
  if (currency === "EUR") return `€${amount}`;
  return currency ? `${currency} ${amount}` : amount;
}

export function tailorBands(
  items: readonly { score: number | null; tailoredScore: number | null }[],
): { higher: number; same: number; lower: number } | null {
  const pairs = items.flatMap((item) =>
    item.score === null || item.tailoredScore === null ? [] : [{ score: item.score, tailoredScore: item.tailoredScore }],
  );
  if (pairs.length === 0) return null;
  return {
    higher: pairs.filter((item) => item.tailoredScore > item.score).length,
    same: pairs.filter((item) => item.tailoredScore === item.score).length,
    lower: pairs.filter((item) => item.tailoredScore < item.score).length,
  };
}

export function tailorLift(
  items: readonly { score: number | null; tailoredScore: number | null }[],
): { compared: number; higher: number; lift: number | null } {
  const pairs = items.flatMap((item) =>
    item.score === null || item.tailoredScore === null ? [] : [{ score: item.score, tailoredScore: item.tailoredScore }],
  );
  if (pairs.length === 0) return { compared: 0, higher: 0, lift: null };
  const higher = pairs.filter((item) => item.tailoredScore > item.score).length;
  const lift = Math.round(pairs.reduce((sum, item) => sum + item.tailoredScore - item.score, 0) / pairs.length);
  return { compared: pairs.length, higher, lift };
}

function parseSalaryRange(text: string): { min: number; max: number; currency: string; hourly: boolean } | null {
  const parts = text.trim().split(/\s+(?:–|—|-|to)\s+/i);
  if (parts.length !== 2) return null;
  const left = parseSalarySide(parts[0] ?? "");
  const right = parseSalarySide(parts[1] ?? "");
  if (!left || !right) return null;
  const currency = left.currency || right.currency;
  if (!currency || (left.currency && right.currency && left.currency !== right.currency)) return null;
  const period = salaryPeriod(text);
  const scale = period === "hour" ? HOURS_A_YEAR : period === "month" ? 12 : 1;
  const min = Math.min(left.amount, right.amount) * scale;
  const max = Math.max(left.amount, right.amount) * scale;
  if (!Number.isFinite(min) || !Number.isFinite(max) || max < 1000) return null;
  return { min, max, currency, hourly: period === "hour" };
}

function parseSalarySide(side: string): { amount: number; currency: string | null } | null {
  const cleaned = side
    .replace(/\/\s*(?:yr|year|hr|hour|mo|month)\b/gi, "")
    .replace(/\b(?:a|per)\s+(?:year|hour|month)\b/gi, "")
    .trim();
  const match = cleaned.match(/^(?:(USD|CAD|AUD|GBP|EUR|\$|£|€)\s*)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)(\s*[kK])?(?:\s*(USD|CAD|AUD|GBP|EUR|\$|£|€))?$/);
  if (!match) return null;
  const amount = Number((match[2] ?? "").replace(/,/g, "")) * (match[3] ? 1000 : 1);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return { amount, currency: salaryCurrency(match[1] || match[4] || "") };
}

function salaryCurrency(mark: string): string | null {
  if (mark === "$" || mark === "USD") return "USD";
  if (mark === "£" || mark === "GBP") return "GBP";
  if (mark === "€" || mark === "EUR") return "EUR";
  if (mark === "CAD" || mark === "AUD") return mark;
  return null;
}

function salaryPeriod(text: string): "year" | "hour" | "month" {
  if (/\/\s*(?:hr|hour)|\b(?:a|per)\s+hour\b/i.test(text)) return "hour";
  if (/\/\s*(?:mo|month)|\b(?:a|per)\s+month\b/i.test(text)) return "month";
  return "year";
}

function average(values: readonly (number | null)[]): number | null {
  const numbers = values.filter((value): value is number => value !== null && Number.isFinite(value));
  if (numbers.length === 0) return null;
  return Math.round(numbers.reduce((sum, value) => sum + value, 0) / numbers.length);
}

function weekStart(date: Date): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = copy.getDay();
  copy.setDate(copy.getDate() + (day === 0 ? -6 : 1 - day));
  return copy;
}

function weekKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function parseWeekKey(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}
