import { describe, expect, it } from "vitest";
import { applicationPage, listOrder, orderedApplications, pageChoice, statusFilter } from "./list-page";
import type { Application } from "./types";

const items = Array.from({ length: 25 }, (_, index) => index + 1);

function application(id: string, status: Application["status"], createdAt: string): Application {
  return {
    id,
    company: id,
    role: "",
    url: "",
    salary: "",
    status,
    createdAt,
    score: null,
    tailoredScore: null,
    aiScore: null,
    notes: "",
    headline: "",
    resumeName: "",
  };
}

describe("application pages", () => {
  it("defaults an unknown page size to 10", () => {
    expect(pageChoice(null)).toBe("10");
    expect(pageChoice("12")).toBe("10");
    expect(pageChoice("all")).toBe("all");
  });

  it("shows the first page and clamps a page past the end", () => {
    expect(applicationPage(items, "10", 0)).toMatchObject({ pageIndex: 0, pages: 3, items: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], from: 1, to: 10 });
    expect(applicationPage(items, "10", 2)).toMatchObject({ pageIndex: 2, pages: 3, items: [21, 22, 23, 24, 25], from: 21, to: 25 });
    expect(applicationPage(items, "10", 8).pageIndex).toBe(2);
  });

  it("filters by status and sorts newest or oldest", () => {
    const listed = [
      application("a", "applied", "2026-03-01"),
      application("b", "interview", "2026-01-01"),
      application("c", "applied", "2026-02-01"),
    ];
    expect(statusFilter("nope")).toBe("all");
    expect(listOrder("oldest")).toBe("oldest");
    expect(orderedApplications(listed, "applied", "newest").map((item) => item.id)).toEqual(["a", "c"]);
    expect(orderedApplications(listed, "all", "oldest").map((item) => item.id)).toEqual(["b", "c", "a"]);
  });

  it("returns every application when the size is all", () => {
    const page = applicationPage(items, "all", 4);
    expect(page.pages).toBe(1);
    expect(page.pageIndex).toBe(0);
    expect(page.items).toHaveLength(25);
    expect(page).toMatchObject({ from: 1, to: 25 });
  });
});
