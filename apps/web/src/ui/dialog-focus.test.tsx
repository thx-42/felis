// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { DialogFocus } from "./dialog-focus.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function tab(shiftKey = false): boolean {
  const event = new KeyboardEvent("keydown", {
    key: "Tab",
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
  document.activeElement?.dispatchEvent(event);
  return event.defaultPrevented;
}

test("a dialog takes the focus, keeps Tab inside and gives the focus back", async () => {
  const opener = document.createElement("button");
  const host = document.createElement("div");
  document.body.append(opener, host);
  opener.focus();
  const root = createRoot(host);

  await act(async () => {
    root.render(
      <DialogFocus>
        <section role="dialog">
          <button type="button" id="first" />
          <button type="button" id="last" />
        </section>
      </DialogFocus>,
    );
  });
  expect(document.activeElement?.getAttribute("role")).toBe("dialog");
  expect(tab(true)).toBe(true);

  host.querySelector<HTMLElement>("#last")?.focus();
  tab();
  expect(document.activeElement?.id).toBe("first");
  tab(true);
  expect(document.activeElement?.id).toBe("last");

  await act(async () => {
    root.unmount();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(document.activeElement).toBe(opener);
  document.body.innerHTML = "";
});
