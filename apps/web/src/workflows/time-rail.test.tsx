// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { TimeRail } from "./time-rail.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
});

function Harness({ onChange }: { onChange: (cron: string) => void }) {
  const [cron, setCron] = useState("0 8 * * 1");
  return (
    <TimeRail
      runs={[]}
      selectedRunId={undefined}
      onSelect={() => undefined}
      onLatest={() => undefined}
      schedule={{
        cron,
        onChange: (next) => {
          onChange(next);
          setCron(next);
        },
      }}
    />
  );
}

test("arrow keys on the time rail change the trigger hour", () => {
  const onChange = vi.fn();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  act(() => root.render(<Harness onChange={onChange} />));
  const slider = host.querySelector('[role="slider"]');
  if (!(slider instanceof HTMLElement)) throw new Error("missing slider");
  expect(slider.getAttribute("aria-valuetext")).toBe("8 h");
  act(() => {
    slider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
  });
  expect(onChange).toHaveBeenLastCalledWith("0 9 * * 1");
  expect(slider.getAttribute("aria-valuetext")).toBe("9 h");
  act(() => {
    slider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }),
    );
  });
  expect(onChange).toHaveBeenLastCalledWith("0 8 * * 1");
  expect(slider.getAttribute("aria-valuenow")).toBe("8");
});
