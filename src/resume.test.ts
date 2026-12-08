import { describe, expect, it } from "vitest";
import { analyze } from "./ats";
import { coverLetter, resumeText, tailoredHeadline } from "./resume";
import { emptyProfile, type Profile } from "./types";

function profile(patch: Partial<Profile> = {}): Profile {
  return { ...emptyProfile, ...patch };
}

describe("resume text", () => {
  it("builds a headline only from skills the profile has", () => {
    const data = profile({ targetTitle: "QA Automation Engineer", skills: ["Playwright"] });
    const analysis = analyze(data, "Requirements\n- Playwright\n- Selenium");
    expect(tailoredHeadline(data, analysis)).toBe(
      "QA Automation Engineer with hands-on experience in Playwright.",
    );
  });

  it("does not add a missing tool to the resume", () => {
    const data = profile({ fullName: "Ada", skills: ["Playwright"] });
    const analysis = analyze(data, "Requirements\n- Playwright or Selenium");
    const text = resumeText(data, analysis);
    expect(text).toContain("Playwright");
    expect(text).not.toContain("Selenium");
  });

  it("addresses the company and does not claim a missing skill", () => {
    const data = profile({ fullName: "Ada", summary: "I automate UI checks." });
    const analysis = analyze(data, "Requirements\n- Playwright");
    const letter = coverLetter(data, analysis, "Acme", "QA Automation Engineer");
    expect(letter).toContain("at Acme");
    expect(letter).toContain("I automate UI checks.");
    expect(letter).not.toContain("Playwright");
  });
});
