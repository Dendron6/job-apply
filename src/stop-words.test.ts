import { describe, expect, it } from "vitest";
import { matchStopWords, normalizeStopWords } from "./stop-words";

describe("normalizeStopWords", () => {
  it("trims, drops short words, and keeps the first casing", () => {
    expect(normalizeStopWords(["  Java ", "java", "C", "  security   clearance "])).toEqual(["Java", "security clearance"]);
  });
});

describe("matchStopWords", () => {
  it("finds a word without matching a longer one", () => {
    expect(matchStopWords("Strong JavaScript and some Java.", ["Java", "JavaScript"])).toEqual(["Java", "JavaScript"]);
    expect(matchStopWords("Strong JavaScript skills.", ["Java"])).toEqual([]);
  });

  it("matches a phrase and symbols once", () => {
    expect(matchStopWords("Must have C++ and a security clearance.", ["C++", "clearance", "security clearance"])).toEqual([
      "C++",
      "security clearance",
    ]);
  });

  it("returns nothing when the list or the job is empty", () => {
    expect(matchStopWords("Java", [])).toEqual([]);
    expect(matchStopWords("   ", ["Java"])).toEqual([]);
  });
});
