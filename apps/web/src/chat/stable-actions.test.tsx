// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import type { CardActions } from "./message-list.tsx";
import { useCardActions } from "./stable-actions.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const seen: CardActions[] = [];
const applied: string[] = [];

function Probe({ name }: { name: string }) {
  seen.push(
    useCardActions(
      undefined,
      { workspaceId: "w1", onApplied: () => applied.push(name) },
      async () => undefined,
    ),
  );
  return null;
}

test("what a message may do stays the same object, and does what was asked last", async () => {
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Probe name="first" />));
  await act(async () => root.render(<Probe name="second" />));
  expect(seen.at(-1)).toBe(seen[0]);
  seen[0]?.onApplied();
  expect(applied).toEqual(["second"]);
  await act(async () => root.unmount());
});
