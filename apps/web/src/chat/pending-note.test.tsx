// @vitest-environment happy-dom
import type { Delivery } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { allRights, MessageActionsContext } from "./message-actions.tsx";
import { PendingNote } from "./pending-note.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function show(authorMemberId: string, pending: Delivery): HTMLElement {
  const root = document.createElement("div");
  document.body.append(root);
  const instance = createRoot(root);
  roots.push(instance);
  act(() =>
    instance.render(
      <QueryClientProvider client={new QueryClient()}>
        <MessageActionsContext.Provider
          value={{
            workspaceId: "w",
            threadId: "t",
            selfMemberId: "me",
            rights: allRights,
          }}
        >
          <PendingNote
            messageId="m1"
            authorMemberId={authorMemberId}
            pending={pending}
          />
        </MessageActionsContext.Provider>
      </QueryClientProvider>,
    ),
  );
  return root;
}

test("its author hurries a message kept for the end of the task", async () => {
  const fetchMock = vi.fn(
    async (_path: string) =>
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);
  const root = show("me", "later");
  expect(root.textContent).toContain(
    "En attente : il le lira à la fin de sa tâche.",
  );
  const hurry = root.querySelector("button");
  expect(hurry?.textContent).toBe("Envoyer maintenant");
  await act(async () => hurry?.click());
  expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/messages/m1/now");
});

test("a refused hurry shows the server's error", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (_path: string) =>
        new Response(
          JSON.stringify({ code: "FORBIDDEN", message: "Pas maintenant." }),
          { status: 403 },
        ),
    ),
  );
  const root = show("me", "later");
  const hurry = root.querySelector("button");
  expect(hurry).toBeDefined();
  await act(async () => hurry?.click());
  await vi.waitFor(() =>
    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      "Pas maintenant.",
    ),
  );
});

test("no hurry button on someone else's message, nor on one already read at the next step", () => {
  expect(show("someone", "later").querySelector("button")).toBeNull();
  const next = show("me", "now");
  expect(next.textContent).toContain(
    "Pas encore lu : il le lira à sa prochaine étape.",
  );
  expect(next.querySelector("button")).toBeNull();
});
