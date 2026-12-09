import { describe, expect, it } from "vitest";
import { addedParts, skillPieces } from "./resume-diff";

describe("addedParts", () => {
  it("marks only the words that were not in the original", () => {
    const parts = addedParts("Built UI checks with Playwright.", "Automated UI checks with Playwright and SQL.");
    expect(parts.filter((part) => part.added).map((part) => part.text).join("")).toContain("Automated");
    expect(parts.filter((part) => part.added).map((part) => part.text).join("")).toContain("SQL");
    expect(parts.filter((part) => !part.added).map((part) => part.text).join("")).toContain("UI checks with Playwright");
  });

  it("lifts an added skill out of the surrounding sentence", () => {
    expect(skillPieces("QA engineer who uses Playwright and test planning.", ["test planning"])).toEqual([
      { text: "QA engineer who uses Playwright and ", tile: false },
      { text: "test planning", tile: true },
      { text: ".", tile: false },
    ]);
  });

  it("adds nothing when the text is unchanged", () => {
    const text = "03/2021 - 03/2024 QA Engineer\n- Built UI checks with Playwright.";
    expect(addedParts(text, text).every((part) => !part.added)).toBe(true);
  });
});