import { expect, test, vi } from "vitest";

vi.mock("electron", () => ({ shell: { openExternal: vi.fn() } }));

const { isInstanceUrl, useInstance } = await import("./instance-session.ts");

test("the token goes to the instance, WebSockets included, and nowhere else", () => {
  useInstance({ origin: "http://localhost:59762", token: "t" });
  expect(isInstanceUrl("http://localhost:59762/api/me")).toBe(true);
  expect(isInstanceUrl("ws://localhost:59762/api/workspaces/w/terminal")).toBe(
    true,
  );
  expect(isInstanceUrl("ws://localhost:1234/terminal")).toBe(false);
  expect(isInstanceUrl("https://example.com/")).toBe(false);
  expect(isInstanceUrl("wss://localhost:59762/x")).toBe(false);
});
