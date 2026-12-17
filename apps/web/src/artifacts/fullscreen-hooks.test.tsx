// @vitest-environment happy-dom
import { act, type ReactElement, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { useBoardKeys, useBoardRelay } from "./fullscreen-hooks.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mounted: ReturnType<typeof createRoot>[] = [];
afterEach(() => {
  act(() => {
    for (const root of mounted.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
});

function mount(element: ReactElement) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  mounted.push(root);
  act(() => root.render(element));
}

function Harness({
  frame,
  onEscape,
  sibling,
}: {
  frame: () => Window | null;
  onEscape: () => void;
  sibling: () => void;
}) {
  useBoardRelay(frame, { pointer: () => undefined, here: () => undefined });
  useBoardKeys({ escape: onEscape });
  // A sibling bubble listener on window, like ArtifactWindow's onKey: it must
  // not run for an Escape the board relayed from full screen.
  useEffect(() => {
    window.addEventListener("keydown", sibling);
    return () => window.removeEventListener("keydown", sibling);
  }, [sibling]);
  return null;
}

test("an Escape relayed from full screen does not reach a sibling listener", () => {
  const onEscape = vi.fn();
  const sibling = vi.fn();
  const frameWindow = {} as Window;
  mount(
    <Harness frame={() => frameWindow} onEscape={onEscape} sibling={sibling} />,
  );

  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        source: frameWindow as unknown as MessageEvent["source"],
        data: { felis: "design", kind: "key", key: "Escape" },
      }),
    );
  });

  expect(onEscape).toHaveBeenCalledOnce();
  expect(sibling).not.toHaveBeenCalled();
});
