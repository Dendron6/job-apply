import { describe, expect, it } from "vitest";
import { bookmarkletHref, captureFromHash, fieldsFromCapture } from "./capture";

describe("fieldsFromCapture", () => {
  it("reads a role at a company from the page title", () => {
    const fields = fieldsFromCapture({
      title: "Quality Assurance Engineer (Remote) at Troy Web Consulting | Jobs at Troy Web Consulting",
      role: "Quality Assurance Engineer (Remote)",
      url: "https://careers.troyweb.com/quality-assurance-engineer-remote-308642/",
      text: "Qualifications\n- Playwright",
    });
    expect(fields.role).toBe("Quality Assurance Engineer (Remote)");
    expect(fields.company).toBe("Troy Web Consulting");
    expect(fields.url).toContain("troyweb.com");
    expect(fields.text).toContain("Playwright");
  });

  it("ignores LinkedIn as the company name", () => {
    const fields = fieldsFromCapture({
      title: "QA Engineer | Acme | LinkedIn",
      role: "QA Engineer",
      company: "LinkedIn",
      text: "Requirements",
    });
    expect(fields.role).toBe("QA Engineer");
    expect(fields.company).toBe("Acme");
  });
});

describe("captureFromHash", () => {
  it("reads a job payload from the hash", () => {
    const hash = `#${encodeURIComponent(JSON.stringify({ title: "QA Engineer", text: "Playwright", url: "https://example.com/job" }))}`;
    expect(captureFromHash(hash)?.text).toBe("Playwright");
  });

  it("returns null for an empty hash", () => {
    expect(captureFromHash("")).toBeNull();
  });
});

describe("bookmarkletHref", () => {
  it("points at this page and stays valid JavaScript", () => {
    const href = bookmarkletHref("https://dendron6.github.io/job-apply/");
    expect(href.startsWith("javascript:")).toBe(true);
    const code = href.slice("javascript:".length);
    expect(code).toContain("https://dendron6.github.io/job-apply/");
    expect(() => new Function(`"use strict";${code}`)).not.toThrow();
  });
});
