import { describe, expect, it } from "vitest";
import { cycleThemeChoice, msUntilThemeChange, parseThemeChoice, resolveTheme, themeChoiceForScreen } from "./theme";

describe("theme", () => {
  it("uses dark at night even when the browser is light", () => {
    expect(resolveTheme("auto", false, 21)).toBe("dark");
    expect(resolveTheme("auto", false, 2)).toBe("dark");
  });

  it("uses dark during the day when the browser is dark", () => {
    expect(resolveTheme("auto", true, 14)).toBe("dark");
  });

  it("uses light in the daytime when the browser is light", () => {
    expect(resolveTheme("auto", false, 14)).toBe("light");
    expect(resolveTheme("auto", false, 7)).toBe("light");
    expect(resolveTheme("auto", false, 18)).toBe("light");
  });

  it("keeps the sign-in screen on automatic", () => {
    expect(themeChoiceForScreen("dark", false)).toBe("auto");
    expect(themeChoiceForScreen("light", false)).toBe("auto");
    expect(themeChoiceForScreen("dark", true)).toBe("dark");
  });

  it("lets a manual choice override the browser and the clock", () => {
    expect(resolveTheme("light", true, 23)).toBe("light");
    expect(resolveTheme("dark", false, 12)).toBe("dark");
  });

  it("cycles Auto, Light, then Dark", () => {
    expect(cycleThemeChoice("auto")).toBe("light");
    expect(cycleThemeChoice("light")).toBe("dark");
    expect(cycleThemeChoice("dark")).toBe("auto");
  });

  it("treats an unknown saved value as Auto", () => {
    expect(parseThemeChoice(null)).toBe("auto");
    expect(parseThemeChoice("sepia")).toBe("auto");
  });

  it("waits until the next 7am or 7pm change", () => {
    expect(msUntilThemeChange(new Date(2026, 11, 9, 14, 0, 0))).toBe(5 * 60 * 60 * 1000 + 1000);
    expect(msUntilThemeChange(new Date(2026, 11, 9, 21, 0, 0))).toBe(10 * 60 * 60 * 1000 + 1000);
    expect(msUntilThemeChange(new Date(2026, 11, 9, 3, 30, 0))).toBe(3.5 * 60 * 60 * 1000 + 1000);
  });
});
