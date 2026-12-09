import { describe, expect, it } from "vitest";
import { scoreColor } from "./score-color";

function hue(color: string): number {
  return Number(color.slice(4, color.indexOf(" ")));
}

describe("scoreColor", () => {
  it("keeps 50% and below red", () => {
    expect(scoreColor(50)).toBe(scoreColor(0));
    expect(hue(scoreColor(50))).toBeLessThan(10);
  });

  it("moves from red toward amber between 50 and 75", () => {
    const at55 = hue(scoreColor(55));
    const at65 = hue(scoreColor(65));
    const at74 = hue(scoreColor(74));
    expect(at55).toBeGreaterThan(hue(scoreColor(50)));
    expect(at65).toBeGreaterThan(at55);
    expect(at65).toBeGreaterThan(20);
    expect(at74).toBeGreaterThan(at65);
    expect(at74).toBeLessThan(55);
  });

  it("uses one green from 75 upward", () => {
    expect(scoreColor(75)).toBe(scoreColor(100));
    expect(hue(scoreColor(75))).toBeGreaterThan(120);
  });
});
