import { describe, expect, it } from "vitest";
import { responseSplit, scoreAverages, statusCounts, tailorLift, weeklyCounts } from "./stats";
import type { Application, Status } from "./types";

function application(status: Status, createdAt: string, score: number | null = null, tailoredScore: number | null = null): Application {
  return {
    id: `${status}-${createdAt}`,
    company: status,
    role: "",
    url: "",
    salary: "",
    status,
    createdAt,
    score,
    tailoredScore,
    aiScore: null,
    notes: "",
    headline: "",
    resumeName: "",
  };
}

describe("application statistics", () => {
  const now = new Date(2026, 11, 9);

  it("counts every status, including zeros", () => {
    const counts = statusCounts([application("applied", "2026-12-08"), application("applied", "2026-12-09"), application("offer", "2026-12-01")]);
    expect(counts.map((item) => item.count)).toEqual([0, 2, 0, 0, 1, 0]);
  });

  it("groups additions by week and keeps empty weeks in between", () => {
    const weeks = weeklyCounts(
      [application("applied", "2026-11-24T12:00:00"), application("applied", "2026-12-08T12:00:00"), application("draft", "not-a-date")],
      now,
    );
    expect(weeks.map((week) => week.count)).toEqual([1, 0, 1]);
    expect(weeks[0]?.label).toBe("Nov 23");
    expect(weeks[2]?.label).toBe("Dec 7");
  });

  it("counts replies, interviews, and offers as responses", () => {
    const split = responseSplit([
      application("draft", "2026-12-01"),
      application("applied", "2026-12-02"),
      application("replied", "2026-12-03"),
      application("interview", "2026-12-04"),
      application("offer", "2026-12-05"),
      application("rejected", "2026-12-06"),
    ]);
    expect(split).toEqual({ sent: 5, moved: 3 });
  });

  it("averages scores by status and the tailor lift", () => {
    const items = [
      application("applied", "2026-12-01", 60, 70),
      application("applied", "2026-12-02", 80, 80),
      application("rejected", "2026-12-03", 50, null),
    ];
    expect(scoreAverages(items)).toEqual([
      { id: "applied", label: "Applied", original: 70, tailored: 75 },
      { id: "rejected", label: "Rejected", original: 50, tailored: null },
    ]);
    expect(tailorLift(items)).toEqual({ compared: 2, higher: 1, lift: 5 });
  });
});