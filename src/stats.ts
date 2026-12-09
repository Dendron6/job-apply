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
