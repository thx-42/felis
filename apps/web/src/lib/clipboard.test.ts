// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from "vitest";
import { copyText } from "./clipboard.ts";

const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");

afterEach(() => {
  if (original) {
    Object.defineProperty(navigator, "clipboard", original);
  } else {
    Reflect.deleteProperty(navigator, "clipboard");
  }
  vi.unstubAllGlobals();
});

function clipboardOf(writeText: (value: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
}

test("a successful write reports no error", async () => {
  const writeText = vi.fn(async (_value: string) => undefined);
  clipboardOf(writeText);
  await expect(copyText("secret")).resolves.toEqual({ ok: true });
  expect(writeText).toHaveBeenCalledWith("secret");
});

test("a refused write returns the user-facing error", async () => {
  clipboardOf(async () => {
    throw new DOMException("denied", "NotAllowedError");
  });
  const result = await copyText("secret");
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).not.toBe("");
});

test("a page without a clipboard API reports the same error", async () => {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: undefined,
  });
  const result = await copyText("secret");
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).not.toBe("");
});
