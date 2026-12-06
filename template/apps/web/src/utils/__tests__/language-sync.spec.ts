import { describe, expect, it } from "vitest";
import { resolveLanguageSync } from "../language-sync";

// A fixed list, not SUPPORTED_LANGUAGES: the rules need two locales to exercise,
// whatever the app ships.
const supported = ["en", "it"] as const;

describe("resolveLanguageSync", () => {
  it("saves the current locale when nothing is saved", () => {
    expect(resolveLanguageSync({ saved: undefined, current: "it", supported })).toEqual({ save: "it" });
  });

  it("redirects to the saved locale when it differs from the current one", () => {
    expect(resolveLanguageSync({ saved: "it", current: "en", supported })).toEqual({ redirectTo: "it" });
  });

  it("does nothing when the saved locale matches the current one", () => {
    expect(resolveLanguageSync({ saved: "it", current: "it", supported })).toEqual({});
  });

  it("overwrites an unsupported saved value with the current locale", () => {
    expect(resolveLanguageSync({ saved: "fr", current: "en", supported })).toEqual({ save: "en" });
  });

  it("saves the first supported locale when the current one is unsupported", () => {
    expect(resolveLanguageSync({ saved: undefined, current: "fr", supported })).toEqual({ save: "en" });
  });
});
