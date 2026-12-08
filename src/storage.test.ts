import { describe, expect, it } from "vitest";
import { exportData, importData } from "./storage";
import { emptyProfile, type Application } from "./types";

function application(patch: Partial<Application> = {}): Application {
  return {
    id: "app-1",
    company: "Troy Web",
    role: "QA Engineer",
    url: "",
    status: "applied",
    createdAt: "2026-12-08T00:00:00.000Z",
    score: 80,
    notes: "",
    headline: "",
    resumeName: "Ada-Troy-Web.pdf",
    ...patch,
  };
}

describe("backup resumes", () => {
  it("keeps a resume file name on an application", () => {
    const backup = exportData(emptyProfile, [application()]);
    const imported = importData(backup);
    expect(imported?.applications[0]?.resumeName).toBe("Ada-Troy-Web.pdf");
    expect(imported?.resumes).toEqual([]);
  });

  it("round-trips resume PDF data and still reads an older backup", () => {
    const withFile = exportData(emptyProfile, [application()], [{ id: "app-1", fileName: "Ada-Troy-Web.pdf", data: "YQ==" }]);
    expect(importData(withFile)?.resumes).toEqual([{ id: "app-1", fileName: "Ada-Troy-Web.pdf", data: "YQ==" }]);

    const older = importData({ version: 1, profile: emptyProfile, applications: [{ ...application(), resumeName: undefined }] });
    expect(older?.applications[0]?.resumeName).toBe("");
    expect(older?.resumes).toEqual([]);
  });
});
