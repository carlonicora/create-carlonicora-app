import { enAU, enGB, enUS } from "date-fns/locale";
import { describe, expect, it } from "vitest";
import { dateFnsLocaleFor } from "../dateFnsLocale";

describe("dateFnsLocaleFor", () => {
  it("maps regional locales exactly", () => {
    expect(dateFnsLocaleFor("en-GB")).toBe(enGB);
    expect(dateFnsLocaleFor("en-US")).toBe(enUS);
    expect(dateFnsLocaleFor("en-AU")).toBe(enAU);
  });

  it("falls back to the base language", () => {
    expect(dateFnsLocaleFor("en")).toBe(enUS);
    expect(dateFnsLocaleFor("en-SG")).toBe(enUS);
  });

  it("falls back to enUS for an unknown language", () => {
    expect(dateFnsLocaleFor("fr-FR")).toBe(enUS);
  });

  it("carries the regional first day of the week", () => {
    expect(enGB.options?.weekStartsOn).toBe(1);
    expect(enUS.options?.weekStartsOn).toBe(0);
  });
});
