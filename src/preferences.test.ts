import { describe, expect, it } from "vitest";
import { accentChoice, defaultStatusChoice, densityChoice } from "./preferences";
import { syncLabel } from "./sync-label";

describe("preferences", () => {
  it("falls back to indigo for an unknown accent", () => {
    expect(accentChoice("teal")).toBe("teal");
    expect(accentChoice("neon")).toBe("indigo");
    expect(accentChoice(null)).toBe("indigo");
  });

  it("keeps comfortable unless compact is chosen", () => {
    expect(densityChoice("compact")).toBe("compact");
    expect(densityChoice("tiny")).toBe("comfortable");
  });

  it("defaults new applications to applied", () => {
    expect(defaultStatusChoice("draft")).toBe("draft");
    expect(defaultStatusChoice("hired")).toBe("applied");
    expect(defaultStatusChoice(null)).toBe("applied");
  });
});

describe("syncLabel", () => {
  const now = Date.UTC(2026, 11, 14, 12, 0, 0);

  it("shows saving while a save is running", () => {
    expect(syncLabel({ pending: 1, lastSynced: now, failed: false }, now)).toBe("Saving to your account…");
  });

  it("reports a failed save", () => {
    expect(syncLabel({ pending: 0, lastSynced: now, failed: true }, now)).toContain("failed");
  });

  it("counts minutes and hours", () => {
    expect(syncLabel({ pending: 0, lastSynced: now - 10_000, failed: false }, now)).toBe("Synced just now");
    expect(syncLabel({ pending: 0, lastSynced: now - 5 * 60_000, failed: false }, now)).toBe("Synced 5 min ago");
    expect(syncLabel({ pending: 0, lastSynced: now - 3 * 3_600_000, failed: false }, now)).toBe("Synced 3 h ago");
  });

  it("says when nothing synced yet", () => {
    expect(syncLabel({ pending: 0, lastSynced: null, failed: false }, now)).toBe("Not synced yet");
  });
});
