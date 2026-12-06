import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  set: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ set: mocks.set, delete: mocks.delete }),
}));

vi.mock("@/utils/cookieSecurity", () => ({ SECURE_COOKIES: false }));

import { updateToken } from "../auth-cookies";

describe("updateToken", () => {
  beforeEach(() => {
    mocks.set.mockReset();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("sets the token cookie for one year", async () => {
    await updateToken({ token: "t" });

    expect(mocks.set).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "token",
        value: "t",
        httpOnly: false,
        path: "/",
        expires: new Date("2027-01-01T00:00:00Z"),
      }),
    );
  });
});
