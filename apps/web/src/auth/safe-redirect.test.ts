import { describe, expect, it } from "vitest";
import { safeRedirect } from "./safe-redirect.ts";

describe("safeRedirect", () => {
  it("keeps a same-site path with its query", () => {
    expect(safeRedirect("/device?user_code=AB")).toBe("/device?user_code=AB");
  });

  it("falls back home for anything that could leave the site", () => {
    expect(safeRedirect("//evil.com")).toBe("/");
    expect(safeRedirect("/\\evil.com")).toBe("/");
    expect(safeRedirect("https://evil.com")).toBe("/");
    expect(safeRedirect("/..//evil.com")).toBe("/");
    expect(safeRedirect("/%2e%2e//evil.com")).toBe("/");
    expect(safeRedirect("/\t/evil.com")).toBe("/");
    expect(safeRedirect(undefined)).toBe("/");
    expect(safeRedirect(42)).toBe("/");
  });
});
