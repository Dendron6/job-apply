import { describe, expect, it } from "vitest";
import { textFromPdf } from "./pdf-text";
import { pdfText, resumeFileName, resumePdf } from "./resume-pdf";
import { emptyProfile, type Profile } from "./types";

function profile(patch: Partial<Profile> = {}): Profile {
  return { ...emptyProfile, ...patch };
}

function copyBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

describe("resume pdf", () => {
  it("names the file from the person, company, and role", () => {
    const name = resumeFileName(profile({ fullName: "Ada Lovelace" }), "Troy Web", "QA Engineer");
    expect(name).toBe("Ada-Lovelace-Troy-Web-QA-Engineer.pdf");
  });

  it("writes only the profile text into the PDF", async () => {
    const bytes = await resumePdf(
      profile({
        fullName: "Ada Lovelace",
        targetTitle: "QA Automation Engineer",
        email: "ada@example.com",
        skills: ["Playwright"],
        experience: "Built UI checks with Playwright.",
        education: "State University",
      }),
    );
    const text = await textFromPdf(copyBuffer(bytes));
    expect(text).toContain("Ada Lovelace");
    expect(text).toContain("Playwright");
    expect(text).toContain("Built UI checks with Playwright.");
    expect(text).toContain("State University");
    expect(text).not.toContain("Selenium");
  });

  it("keeps a long resume readable on a later page", async () => {
    const lines = Array.from({ length: 80 }, (_, index) => `Experience line ${index + 1} with enough words to wrap.`);
    lines.push("END OF EXPERIENCE");
    const bytes = await resumePdf(profile({ fullName: "Ada Lovelace", experience: lines.join("\n") }));
    const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as {
      getDocument: (src: { data: ArrayBuffer }) => { promise: Promise<{ numPages: number }> };
    };
    const pdf = await pdfjs.getDocument({ data: copyBuffer(bytes) }).promise;
    expect(pdf.numPages).toBeGreaterThan(1);
    const text = await textFromPdf(copyBuffer(bytes));
    expect(text).toContain("END OF EXPERIENCE");
  });

  it("drops letters a standard PDF font cannot store", () => {
    expect(pdfText("Denys — QA")).toBe("Denys - QA");
    expect(pdfText("Імʼя")).toBe("");
  });
});
