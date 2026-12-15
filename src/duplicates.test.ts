import { describe, expect, it } from "vitest";
import { findDuplicateApplications } from "./duplicates";

const saved = [
  { company: "Acme", role: "QA Engineer", url: "https://www.linkedin.com/jobs/view/4242/" },
  { company: "Troy Web", role: "QA Engineer", url: "https://careers.troyweb.com/quality-assurance-engineer-remote-308642/?ref=abc" },
];

describe("duplicate applications", () => {
  it("matches the same company and role, ignoring case and extra spaces", () => {
    const matches = findDuplicateApplications(saved, { company: "  acme ", role: "QA   engineer", url: "" });
    expect(matches.map((item) => item.company)).toEqual(["Acme"]);
  });

  it("does not match a different role at the same company", () => {
    expect(findDuplicateApplications(saved, { company: "Acme", role: "Backend Engineer", url: "" })).toEqual([]);
  });

  it("matches the same job link even when the title differs", () => {
    const matches = findDuplicateApplications(saved, {
      company: "Other",
      role: "Different title",
      url: "https://www.linkedin.com/jobs/view/4242",
    });
    expect(matches).toHaveLength(1);
    expect(matches[0]?.company).toBe("Acme");
  });

  it("does not treat two empty links as the same job", () => {
    expect(findDuplicateApplications([{ company: "Acme", role: "QA", url: "" }], { company: "Other", role: "QA", url: "" })).toEqual([]);
  });
});
