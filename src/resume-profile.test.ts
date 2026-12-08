import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { textFromPdf } from "./pdf-text";
import { profileFromResumeText } from "./resume-profile";

const SAMPLE = `
Denys Khomenko
Weymouth MA 02189 | Mobile: (774) 240 4588 | Email: deniskhomenko@yahoo.com
SOFTWARE QA ENGINEER
SUMMARY
• 9+ years of Software Testing experience in all phases of Web/Mobile application testing
• 6+ years Automated Software Testing using WebdriverIO, Pytest, Playwright, Cucumber frameworks
in Python and JS
TECHNICAL SKILLS
Programming: Python, JavaScript, Typescript, SQL, HTML
Test Automation: Selenium WebDriver, WebdriverIO, Pytest, BrowserStack, Playwright, Cucumber
EXPERIENCE
04/2025 - 10/2026 Software QA Engineer, Washington Metro Area Transit Authority,
Washington, DC
• Led the development of Automation Framework using Playwright in Typescript
EDUCATION
Master’s degree in Business Administration, UMass Dartmouth, North
Dartmouth, MA
References available upon request
`;

describe("profileFromResumeText", () => {
  it("maps a text resume into profile fields", () => {
    const profile = profileFromResumeText(SAMPLE);
    expect(profile.fullName).toBe("Denys Khomenko");
    expect(profile.targetTitle).toBe("Software QA Engineer");
    expect(profile.location).toBe("Weymouth MA 02189");
    expect(profile.email).toBe("deniskhomenko@yahoo.com");
    expect(profile.phone).toBe("(774) 240 4588");
    expect(profile.summary).toContain("Playwright");
    expect(profile.summary).toContain("in Python and JS");
    expect(profile.skills).toEqual([
      "Python",
      "JavaScript",
      "Typescript",
      "SQL",
      "HTML",
      "Selenium WebDriver",
      "WebdriverIO",
      "Pytest",
      "BrowserStack",
      "Playwright",
      "Cucumber",
    ]);
    expect(profile.experience).toContain("Washington, DC");
    expect(profile.experience).toContain("Playwright in Typescript");
    expect(profile.education).toContain("UMass Dartmouth");
    expect(profile.education).toContain("Dartmouth, MA");
    expect(profile.education).not.toContain("References");
  });

  it.skipIf(!existsSync("resume/current/Res2026.docx.pdf"))("reads the current resume PDF when the file is present", async () => {
    const bytes = readFileSync("resume/current/Res2026.docx.pdf");
    const profile = profileFromResumeText(await textFromPdf(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)));
    expect(profile.fullName).toBe("Denys Khomenko");
    expect(profile.email).toBe("deniskhomenko@yahoo.com");
    expect(profile.skills).toContain("Playwright");
    expect(profile.skills).toContain("SQL");
    expect(profile.summary).toContain("Postman");
    expect(profile.experience).toContain("Oak Street Health");
    expect(profile.education).toContain("Horlivka");
  });
});
