import { describe, expect, it, vi } from "vitest";
import { approveAddedSkills, draftFromModel, geminiModel, geminiModelLabel, reviewFromModel, reviewPrompt, reviewResume, tailorPrompt, tailorResume, TailorError, testGeminiKey, thinkingLabel, thinkingLevel } from "./gemini";
import { emptyProfile, type Profile } from "./types";

function profile(patch: Partial<Profile> = {}): Profile {
  return {
    ...emptyProfile,
    fullName: "Ada Lovelace",
    email: "ada@example.com",
    phone: "555-0100",
    targetTitle: "QA Automation Engineer",
    skills: ["Playwright", "SQL"],
    summary: "I test web applications.",
    experience: "03/2021 - 03/2024 QA Engineer, Acme, Boston\n- Built UI checks with Playwright.",
    education: "State University",
    ...patch,
  };
}

describe("gemini tailor", () => {
  it("asks for a rewrite without sending contact details", () => {
    const prompt = tailorPrompt(profile(), { company: "Troy Web", role: "QA Engineer", description: "Playwright and SQL" });
    expect(prompt).toContain("Do not add employers");
    expect(prompt).toContain("Built UI checks with Playwright.");
    expect(prompt).toContain("Troy Web");
    expect(prompt).not.toContain("ada@example.com");
    expect(prompt).not.toContain("555-0100");
  });

  it("keeps identity fields and reports a tool the profile does not have", () => {
    const draft = draftFromModel(
      profile(),
      JSON.stringify({
        summary: "QA engineer who uses Playwright and CSS.",
        experience: "03/2021 - 03/2024 QA Engineer, Acme, Boston\n- Built UI checks with Playwright.",
      }),
    );
    expect(draft.profile.fullName).toBe("Ada Lovelace");
    expect(draft.profile.email).toBe("ada@example.com");
    expect(draft.profile.skills).toEqual(["Playwright", "SQL"]);
    expect(draft.profile.education).toBe("State University");
    expect(draft.profile.summary).toContain("CSS");
    expect(draft.addedSkills).toEqual(["CSS"]);
  });

  it("adds an approved skill to the draft resume and leaves the rest pending", () => {
    const draft = draftFromModel(
      profile(),
      JSON.stringify({
        summary: "QA engineer using Playwright, SQL, and CSS.",
        experience: "03/2021 - 03/2024 QA Engineer, Acme, Boston\n- Automated UI checks with Playwright.",
      }),
    );
    const approved = approveAddedSkills(draft, ["CSS"]);
    expect(approved.profile.skills).toEqual(["Playwright", "SQL", "CSS"]);
    expect(approved.addedSkills).toEqual([]);
    expect(draft.profile.skills).toEqual(["Playwright", "SQL"]);
    expect(approveAddedSkills(draft, []).addedSkills).toEqual(["CSS"]);
  });

  it("accepts wording that stays inside the profile", () => {
    const draft = draftFromModel(
      profile(),
      JSON.stringify({
        summary: "QA Automation Engineer focused on Playwright checks and SQL.",
        experience: "03/2021 - 03/2024 QA Engineer, Acme, Boston\n- Automated UI checks with Playwright and SQL.",
      }),
    );
    expect(draft.addedSkills).toEqual([]);
    expect(draft.profile.experience).toContain("03/2021");
  });

  it("discards a draft that drops an employment date", () => {
    expect(() =>
      draftFromModel(
        profile(),
        JSON.stringify({
          summary: "QA engineer.",
          experience: "QA Engineer, Acme\n- Built UI checks with Playwright.",
        }),
      ),
    ).toThrow(TailorError);
  });

  it("sends the profile to Gemini and reads the JSON resume", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      summary: "I test web applications with Playwright.",
                      experience: "03/2021 - 03/2024 QA Engineer, Acme, Boston\n- Built UI checks with Playwright.",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const draft = await tailorResume(profile(), { company: "Acme", role: "QA", description: "Playwright" }, "test-key", fetchImpl);
    expect(draft.addedSkills).toEqual([]);
    expect(draft.profile.summary).toContain("Playwright");
    const call = fetchImpl.mock.calls[0];
    expect(String(call?.[0])).toContain("gemini-3.8-flash");
    const init = call?.[1];
    expect(init?.headers).toMatchObject({ "x-goog-api-key": "test-key" });
    expect(String(init?.body)).toContain('"thinkingLevel":"low"');
    expect(String(init?.body)).not.toContain("ada@example.com");
  });

  it("explains a rejected key", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ error: { message: "API key not valid. Please pass a valid API key." } }), { status: 400 });
    });
    await expect(
      tailorResume(profile(), { company: "Acme", role: "QA", description: "Playwright" }, "bad", fetchImpl),
    ).rejects.toThrow("This Gemini key was rejected");
  });
});

describe("gemini key test", () => {
  it("asks only for the model, with no prompt", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response("{}", { status: 200 }));
    await testGeminiKey(" key ", fetchImpl);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toMatch(/\/models\/gemini-3\.8-flash$/);
    expect(init?.body).toBeUndefined();
    expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe("key");
  });

  it("explains a rejected key", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ error: { message: "API key not valid. Please pass a valid API key." } }), { status: 400 });
    });
    await expect(testGeminiKey("bad", fetchImpl)).rejects.toThrow("This Gemini key was rejected");
  });

  it("checks the chosen model", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response("{}", { status: 200 }));
    await testGeminiKey("key", fetchImpl, "gemini-3.5-flash-lite");
    expect(String(fetchImpl.mock.calls[0]?.[0])).toContain("/models/gemini-3.5-flash-lite");
    expect(fetchImpl.mock.calls[0]?.[1]?.body).toBeUndefined();
  });

  it("needs a key", async () => {
    await expect(testGeminiKey("  ", vi.fn<typeof fetch>())).rejects.toBeInstanceOf(TailorError);
  });
});

describe("gemini review", () => {
  it("asks for an ATS read without sending contact details", () => {
    const prompt = reviewPrompt(profile(), { company: "Troy Web", role: "QA Engineer", description: "Playwright and SQL" });
    expect(prompt).toContain("Do not assume tools");
    expect(prompt).toContain("Built UI checks with Playwright.");
    expect(prompt).toContain("Troy Web");
    expect(prompt).not.toContain("ada@example.com");
    expect(prompt).not.toContain("555-0100");
    expect(prompt).not.toContain("Ada Lovelace");
  });

  it("keeps a score inside 0 to 100 and drops blank notes", () => {
    const review = reviewFromModel(JSON.stringify({
      score: 140,
      matched: [" Playwright ", ""],
      missing: ["Selenium"],
      phrasing: ["Spell out the tool name."],
    }));
    expect(review).toEqual({
      score: 100,
      matched: ["Playwright"],
      missing: ["Selenium"],
      phrasing: ["Spell out the tool name."],
    });
  });

  it("sends the resume to Gemini and reads the score", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      score: 72,
                      matched: ["Playwright"],
                      missing: ["Selenium"],
                      phrasing: ["Spell out SQL."],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const review = await reviewResume(profile(), { company: "Acme", role: "QA", description: "Playwright" }, "test-key", fetchImpl);
    expect(review.score).toBe(72);
    expect(review.missing).toEqual(["Selenium"]);
    const call = fetchImpl.mock.calls[0];
    expect(String(call?.[0])).toContain("gemini-3.8-flash");
    const init = call?.[1];
    expect(init?.headers).toMatchObject({ "x-goog-api-key": "test-key" });
    expect(String(init?.body)).toContain('"thinkingLevel":"low"');
    expect(String(init?.body)).not.toContain("ada@example.com");
    expect(String(init?.body)).not.toContain("555-0100");
  });

  it("sends a deeper thinking level when one is chosen", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ score: 40, matched: [], missing: ["Selenium"], phrasing: [] }) }] } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    await reviewResume(profile(), { company: "Acme", role: "QA", description: "Playwright" }, "test-key", fetchImpl, "high");
    expect(thinkingLevel(null)).toBe("low");
    expect(thinkingLevel("medium")).toBe("medium");
    expect(thinkingLevel("minimal")).toBe("low");
    expect(geminiModel(null)).toBe("gemini-3.8-flash");
    expect(geminiModel("gemini-4-hydrogen")).toBe("gemini-4-hydrogen");
    expect(geminiModelLabel("gemini-4-hydrogen")).toBe("4 Hydrogen");
    expect(thinkingLabel("high")).toBe("Detailed");
    expect(geminiModel("gemini-3.6-flash")).toBe("gemini-3.6-flash");
    expect(geminiModel("gemini-2.5-pro")).toBe("gemini-3.8-flash");
    await reviewResume(profile(), { company: "Acme", role: "QA", description: "Playwright" }, "test-key", fetchImpl, "low", "gemini-3.6-flash");
    expect(String(fetchImpl.mock.calls[1]?.[0])).toContain("gemini-3.6-flash");
    expect(String(fetchImpl.mock.calls[0]?.[1]?.body)).toContain('"thinkingLevel":"high"');
  });
});
