import { describe, expect, it } from "vitest";
import { responseSplit, salaryChart, scoreAverages, statusCounts, tailorBands, tailorLift, weeklyCounts } from "./stats";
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
    expect(tailorBands(items)).toEqual({ higher: 1, same: 1, lower: 0 });
    expect(tailorBands([application("applied", "2026-12-01")])).toBeNull();
  });

  it("charts salary ranges and estimates hourly pay for a year", () => {
    const chart = salaryChart([
      { company: "Troy", role: "QA", salary: "$60,000 – $70,000/yr", createdAt: "2026-12-01" },
      { company: "North", role: "QA", salary: "$135K/yr – $200K/yr", createdAt: "2026-12-02" },
      { company: "Hourly", role: "QA", salary: "$90/hr – $120/hr", createdAt: "2026-12-03" },
      { company: "London", role: "QA", salary: "£60,000 – £80,000", createdAt: "2026-12-04" },
      { company: "Skip", role: "QA", salary: "5-7 years", createdAt: "2026-12-05" },
    ]);
    expect(chart.currency).toBe("USD");
    expect(chart.parsed).toBe(3);
    expect(chart.skipped).toBe(1);
    expect(chart.hourly).toBe(1);
    expect(chart.median).toBe(167_500);
    expect(chart.bars.map((bar) => bar.label)).toEqual(["Hourly · QA", "North · QA", "Troy · QA"]);
    expect(chart.bars[0]).toMatchObject({ min: 90 * 2080, max: 120 * 2080 });
    expect(chart.bars[2]).toMatchObject({ min: 60_000, max: 70_000, text: "$60,000 – $70,000" });
  });

  it("keeps the twelve most recent salary ranges", () => {
    const items = Array.from({ length: 13 }, (_, index) => ({
      company: `C${index}`,
      role: "",
      salary: "$60,000 – $70,000/yr",
      createdAt: `2026-01-${String(index + 1).padStart(2, "0")}`,
    }));
    const chart = salaryChart(items);
    expect(chart.parsed).toBe(13);
    expect(chart.bars).toHaveLength(12);
    expect(chart.bars.some((bar) => bar.label === "C0")).toBe(false);
  });
});