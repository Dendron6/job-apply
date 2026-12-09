import { describe, expect, it } from "vitest";
import { accountName, nameFromMetadata } from "./account-name";

describe("account name", () => {
  it("joins the first and last name and uses their initials", () => {
    expect(accountName("Denys", "Khomenko")).toEqual({ label: "Denys Khomenko", initials: "DK" });
  });

  it("trims extra spaces", () => {
    expect(accountName("  Ada  ", "  Lovelace ")).toEqual({ label: "Ada Lovelace", initials: "AL" });
  });

  it("keeps a single name", () => {
    expect(accountName("Ada", "")).toEqual({ label: "Ada", initials: "A" });
  });

  it("reads the name stored on the account", () => {
    expect(nameFromMetadata({ first_name: "Denys", last_name: "Khomenko" })).toEqual({
      label: "Denys Khomenko",
      initials: "DK",
    });
    expect(nameFromMetadata(undefined)).toEqual({ label: "", initials: "" });
    expect(nameFromMetadata({ first_name: 12 })).toEqual({ label: "", initials: "" });
    expect(nameFromMetadata(undefined, "Denys Khomenko")).toEqual({ label: "Denys Khomenko", initials: "DK" });
  });
});
