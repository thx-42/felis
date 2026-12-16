// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { ResetConfirm } from "./reset-instance.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

test("the final button waits five seconds before it erases anything", () => {
  vi.useFakeTimers();
  const onReset = vi.fn();
  const root = createRoot(
    document.body.appendChild(document.createElement("div")),
  );
  act(() =>
    root.render(
      <ResetConfirm failed={false} onClose={() => {}} onReset={onReset} />,
    ),
  );
  const erase = () =>
    [...document.querySelectorAll("button")].find((button) =>
      button.textContent?.startsWith("Tout effacer"),
    );
  expect(document.body.textContent).toContain("Irréversible");
  expect(erase()?.textContent).toBe("Tout effacer (5)");
  expect(erase()?.disabled).toBe(true);
  for (let second = 0; second < 5; second++) {
    act(() => vi.advanceTimersByTime(1000));
  }
  expect(erase()?.textContent).toBe("Tout effacer");
  act(() => erase()?.click());
  expect(onReset).toHaveBeenCalledOnce();
  act(() => root.unmount());
});
