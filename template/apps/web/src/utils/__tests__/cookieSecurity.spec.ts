import { describe, expect, it } from "vitest";

import { isSecureCookieUrl } from "../cookieSecurity";

describe("isSecureCookieUrl", () => {
  it("returns true for an https app URL", () => {
    expect(isSecureCookieUrl("https://app.{{name}}.com")).toBe(true);
  });

  it("returns false for an http app URL", () => {
    expect(isSecureCookieUrl("http://{{name}}.test:3301")).toBe(false);
  });

  it("returns false for an empty or invalid URL", () => {
    expect(isSecureCookieUrl("")).toBe(false);
    expect(isSecureCookieUrl("not a url")).toBe(false);
  });
});
