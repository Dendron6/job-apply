import { describe, expect, it } from "vitest";
import { analyze } from "./ats";
import { emptyProfile, type Profile } from "./types";

function profile(patch: Partial<Profile> = {}): Profile {
  return { ...emptyProfile, ...patch };
}

describe("analyze", () => {
  it("accepts either tool when the line says or", () => {
    const analysis = analyze(
      profile({ skills: ["Playwright"] }),
      "Requirements\n- Playwright or Selenium\n- SQL",
    );
    expect(analysis.score).toBe(50);
    expect(analysis.missing.map((group) => group.label)).toEqual(["SQL"]);
  });

  it("keeps nice-to-have skills out of the score", () => {
    const analysis = analyze(
      profile({ skills: ["Playwright"] }),
      "Requirements\n- Playwright\n\nNice to have\n- Cypress",
    );
    expect(analysis.score).toBe(100);
    expect(analysis.preferred.map((skill) => skill.label)).toEqual(["Cypress"]);
    expect(analysis.preferred[0]?.matched).toBe(false);
  });

  it("does not treat Java as JavaScript", () => {
    const analysis = analyze(profile({ skills: ["Java"] }), "Requirements\n- JavaScript\n- Playwright");
    expect(analysis.required.flatMap((group) => group.skillIds)).not.toContain("java");
    expect(analysis.required.find((group) => group.skillIds.includes("javascript"))?.matched).toBe(false);
  });

  it("reads a skill from the experience text", () => {
    const analysis = analyze(
      profile({ experience: "Built UI checks in Playwright." }),
      "Requirements\n- Playwright",
    );
    expect(analysis.score).toBe(100);
  });

  it("does not turn CI/CD into an or-group", () => {
    const analysis = analyze(profile({ skills: ["CI/CD"] }), "Requirements\n- CI/CD, GitHub Actions");
    expect(analysis.required).toHaveLength(2);
    expect(analysis.score).toBe(50);
  });

  it("keeps skills on a sentence that starts with Required", () => {
    const analysis = analyze(
      profile({ skills: ["Playwright"] }),
      "Required experience with Playwright",
    );
    expect(analysis.score).toBe(100);
  });

  it("finds a custom skill from the profile", () => {
    const analysis = analyze(profile({ skills: ["Qase"] }), "Requirements\n- Qase");
    expect(analysis.score).toBe(100);
  });

  it("returns no score when the post has no recognizable skills", () => {
    expect(analyze(emptyProfile, "We are a friendly team.").score).toBeNull();
  });

  it("notes a years requirement without scoring it", () => {
    const analysis = analyze(profile({ skills: ["Playwright"] }), "Requirements\n- 3+ years with Playwright");
    expect(analysis.yearsMention).toBe("3+ years");
    expect(analysis.score).toBe(100);
  });
});
