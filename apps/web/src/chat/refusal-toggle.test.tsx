// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import "../i18n/i18n.ts";
import { RefusalToggle } from "./refusal-toggle.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

test("an input shown for its draft stays when the draft is erased", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const show = (ready: boolean) =>
    act(() => root.render(<RefusalToggle ready={ready}>x</RefusalToggle>));
  const collapsed = () =>
    host.firstElementChild?.getAttribute("data-collapsed");
  show(false);
  expect(collapsed()).toBe("true");
  show(true);
  show(false);
  expect(collapsed()).toBe("false");
  act(() => root.unmount());
});
