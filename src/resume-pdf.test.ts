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

  it("keeps roles, bullets, and lines from sitting on each other", async () => {
    const bytes = await resumePdf(
      profile({
        fullName: "Avery Quinn",
        targetTitle: "QA Automation Engineer",
        location: "Austin, TX",
        email: "avery@example.com",
        skills: ["Playwright", "TypeScript", "GitHub Actions", "API testing", "SQL"],
        summary: "Builds UI and API checks that run in CI.\n\nCovers the paths a release has to pass.",
        experience: "03/2021 - 03/2024 QA Engineer, Acme, Austin\n- Built UI checks with Playwright.\n- Covered the checkout API.\n\n01/2019 - 02/2021 SDET, Northwind\n- Wrote SQL checks for the warehouse.",
        projects: "Checkout suite\nAPI smoke pack",
        education: "State University, B.S. Computer Science",
      }),
    );
    const text = await textFromPdf(copyBuffer(bytes));
    expect(text).toContain("QA Engineer, Acme, Austin");
    expect(text).toContain("Built UI checks with Playwright.");
    expect(text).toContain("SDET, Northwind");
    expect(text).not.toContain("•");

    const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as {
      getDocument: (src: { data: ArrayBuffer }) => {
        promise: Promise<{
          numPages: number;
          getPage: (pageNumber: number) => Promise<{ getTextContent: () => Promise<{ items: unknown[] }> }>;
        }>;
      };
    };
    const pdf = await pdfjs.getDocument({ data: copyBuffer(bytes) }).promise;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const content = await pdf.getPage(pageNumber).then((page) => page.getTextContent());
      const ys = content.items
        .filter((item): item is { str: string; transform: number[] } => Boolean(item && typeof item === "object" && "str" in item && "transform" in item))
        .filter((item) => item.str.trim())
        .map((item) => Math.round(item.transform[5] * 10) / 10);
      const lines = [...new Set(ys)].sort((a, b) => b - a);
      for (let index = 1; index < lines.length; index += 1) {
        expect(lines[index - 1] - lines[index]).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it("drops letters a standard PDF font cannot store", () => {
    expect(pdfText("Denys — QA")).toBe("Denys - QA");
    expect(pdfText("Імʼя")).toBe("");
  });
});
