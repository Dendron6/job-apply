import { describe, expect, it } from "vitest";
import { applicationFromRow, applicationToRow, cloudErrorMessage, isUuid, profileFromRow, profileToRow, resumePath } from "./account-data";
import { emptyProfile, type Application } from "./types";

const userId = "11111111-1111-4111-8111-111111111111";

function application(): Application {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    company: "Troy Web",
    role: "QA Engineer",
    url: "https://example.com/job",
    salary: "$120,000 – $150,000/yr",
    status: "applied",
    createdAt: "2026-12-08T00:00:00.000Z",
    score: 80,
    tailoredScore: 92,
    aiScore: 74,
    notes: "Call",
    headline: "QA",
    resumeName: "Ada.pdf",
  };
}

describe("account rows", () => {
  it("stores a profile under the signed-in user", () => {
    const row = profileToRow(userId, { ...emptyProfile, fullName: "Ada", skills: ["Playwright"] });
    expect(row.id).toBe(userId);
    expect(profileFromRow(row).fullName).toBe("Ada");
    expect(profileFromRow(row).skills).toEqual(["Playwright"]);
  });

  it("keeps an application attached to the user and ignores a bad id", () => {
    const row = applicationToRow(userId, application());
    expect(row.user_id).toBe(userId);
    expect(applicationFromRow(row)?.company).toBe("Troy Web");
    expect(applicationFromRow(row)?.tailoredScore).toBe(92);
    expect(applicationFromRow(row)?.aiScore).toBe(74);
    expect(applicationFromRow(row)?.salary).toBe("$120,000 – $150,000/yr");
    expect(applicationFromRow({ ...row, tailored_score: null })?.tailoredScore).toBeNull();
    expect(applicationFromRow({ ...row, ai_score: null })?.aiScore).toBeNull();
    expect(applicationFromRow({ ...row, id: "app-1" })).toBeNull();
    expect(isUuid(application().id)).toBe(true);
  });

  it("puts each resume in that user's folder", () => {
    expect(resumePath(userId, application().id)).toBe(`${userId}/${application().id}.pdf`);
  });

  it("explains a missing score column", () => {
    expect(cloudErrorMessage({ code: "PGRST204", message: "Could not find the 'ai_score' column of 'applications' in the schema cache" })).toBe(
      "Saved in this browser. Add the new column in the Supabase SQL editor so the account can store it.",
    );
  });

  it("explains a missing table", () => {
    expect(cloudErrorMessage({ code: "PGRST205", message: "Could not find the table 'public.profiles' in the schema cache" })).toBe(
      "The account is connected, but the database tables are not created yet.",
    );
  });
});
