// @vitest-environment happy-dom
import type { Message, ThreadState } from "@felis/shared";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { useWorkspaceAnswered } from "./use-workspace-answered.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => {
  document.body.replaceChildren();
});

function message(card: Message["card"]): Message {
  return {
    id: "m-1",
    authorMemberId: "agent-1",
    bodyMd: "",
    runId: null,
    createdAt: "",
    card,
    mentions: { members: [], files: [], artifacts: [], cards: [], skills: [] },
  };
}

function state(messages: Message[]): ThreadState {
  return {
    selfMemberId: "me",
    origin: null,
    cursor: 0,
    messages,
    runs: [],
    toolCalls: [],
  };
}

function Probe({
  state,
  onAnswered,
}: {
  state: ThreadState | undefined;
  onAnswered: () => void;
}) {
  useWorkspaceAnswered(state, onAnswered);
  return null;
}

function mount() {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  return {
    render(state: ThreadState | undefined, onAnswered: () => void) {
      act(() => root.render(<Probe state={state} onAnswered={onAnswered} />));
    },
    unmount() {
      act(() => root.unmount());
    },
  };
}

test("a thread without a workspace card never answers", () => {
  const view = mount();
  let calls = 0;
  view.render(state([message(null)]), () => calls++);
  view.render(
    state([message({ kind: "workspace", name: "Maison" })]),
    () => calls++,
  );
  expect(calls).toBe(0);
  view.unmount();
});

test("a declined workspace card answers once, even after a new render", () => {
  const view = mount();
  let calls = 0;
  const answered = state([
    message({
      kind: "workspace",
      name: "Maison",
      outcome: { kind: "declined" },
    }),
  ]);
  view.render(answered, () => calls++);
  expect(calls).toBe(1);
  view.render(answered, () => calls++);
  view.render(state([]), () => calls++);
  expect(calls).toBe(1);
  view.unmount();
});
