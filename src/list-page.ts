import { STATUSES, type Application, type Status } from "./types";

export const PAGE_CHOICES = ["10", "20", "30", "50", "all"] as const;

export type PageChoice = (typeof PAGE_CHOICES)[number];
export type StatusFilter = "all" | Status;
export type ListOrder = "newest" | "oldest";

export function statusFilter(value: string | null | undefined): StatusFilter {
  if (value != null && STATUSES.some((status) => status.id === value)) return value as Status;
  return "all";
}

export function listOrder(value: string | null | undefined): ListOrder {
  return value === "oldest" ? "oldest" : "newest";
}

export function orderedApplications(items: readonly Application[], status: StatusFilter, order: ListOrder): Application[] {
  const filtered = status === "all" ? [...items] : items.filter((item) => item.status === status);
  const time = (value: string) => {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  };
  filtered.sort((a, b) => {
    const delta = time(a.createdAt) - time(b.createdAt);
    return order === "oldest" ? delta : -delta;
  });
  return filtered;
}

export function pageChoice(value: string | null | undefined): PageChoice {
  if (value === "20" || value === "30" || value === "50" || value === "all") return value;
  return "10";
}

export function applicationPage<T>(items: readonly T[], choice: PageChoice, pageIndex: number): {
  pageIndex: number;
  pages: number;
  items: T[];
  from: number;
  to: number;
} {
  const size = choice === "all" ? Math.max(items.length, 1) : Number(choice);
  const pages = Math.max(1, Math.ceil(items.length / size));
  const index = Math.min(Math.max(0, pageIndex), pages - 1);
  const start = choice === "all" || items.length === 0 ? 0 : index * size;
  const end = choice === "all" ? items.length : start + size;
  const visible = items.slice(start, end);
  return {
    pageIndex: index,
    pages,
    items: visible,
    from: items.length === 0 ? 0 : start + 1,
    to: start + visible.length,
  };
}
