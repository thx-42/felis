// @vitest-environment happy-dom
import type { Message } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { Composer } from "./composer.tsx";
import type { SendOptions } from "./send-flow.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const answered: Message = {
  id: "m1",
  authorMemberId: "agent",
  bodyMd: "Voici le plan.",
  runId: "r1",
  card: null,
  mentions: { members: [], files: [], artifacts: [], cards: [], skills: [] },
  createdAt: "2026-12-06T10:00:00.000Z",
};

const mounted: Root[] = [];
function mountedRoot(element: HTMLElement): Root {
  const root = createRoot(element);
  mounted.push(root);
  return root;
}

beforeEach(() => localStorage.clear());
// A composer left mounted still listens: the next file would wake it.
afterEach(() => {
  for (const root of mounted.splice(0)) act(() => root.unmount());
  document.body.replaceChildren();
});

function render(refuse = false) {
  const sent: { body: string; options: SendOptions }[] = [];
  const replies: (Message | undefined)[] = [];
  const root = document.createElement("div");
  document.body.append(root);
  act(() => {
    mountedRoot(root).render(
      <QueryClientProvider client={new QueryClient()}>
        <Composer
          label="Fil"
          reply={{ message: answered, name: "Minou" }}
          onReply={(message) => replies.push(message)}
          onSend={async (body, _mentions, options) => {
            if (refuse) throw new Error("refused");
            sent.push({ body, options });
          }}
        />
      </QueryClientProvider>,
    );
  });
  const field = root.querySelector("textarea") as HTMLTextAreaElement;
  return { root, field, sent, replies };
}

function type(field: HTMLTextAreaElement, text: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    "value",
  )?.set;
  act(() => {
    setter?.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function press(target: EventTarget, key: string) {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });
}

test("a message leaves at once with the message it answers", async () => {
  const { field, sent, replies } = render();
  type(field, "Et le budget ?");
  await act(async () => press(field, "Enter"));
  expect(field.value).toBe("");
  expect(sent).toEqual([
    {
      body: "Et le budget ?",
      options: { replyToId: "m1", delivery: "now" },
    },
  ]);
  expect(replies).toEqual([undefined]);
});

test("Enter during an IME composition neither sends nor gives up the reply", async () => {
  const { field, sent, replies } = render();
  type(field, "にほんご");
  await act(async () => {
    field.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
        isComposing: true,
      }),
    );
    field.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
        isComposing: true,
      }),
    );
  });
  expect(sent).toEqual([]);
  expect(replies).toEqual([]);
  expect(field.value).toBe("にほんご");
});

test("a refused message comes back into the field with its reply", async () => {
  const { field, sent, replies } = render(true);
  type(field, "Oups");
  await act(async () => press(field, "Enter"));
  expect(sent).toHaveLength(0);
  expect(field.value).toBe("Oups");
  expect(replies).toEqual([undefined, answered]);
});

test("Shift+Enter is a new line even while the menu is open; Enter picks", () => {
  const root = document.createElement("div");
  document.body.append(root);
  act(() => {
    mountedRoot(root).render(
      <QueryClientProvider client={new QueryClient()}>
        <Composer
          label="Fil"
          onSend={async () => {}}
          suggest={{
            workspaceId: "w1",
            members: [
              { id: "a1", kind: "agent", handle: "mimi", displayName: "Mimi" },
            ],
            files: [],
            artifacts: [],
          }}
        />
      </QueryClientProvider>,
    );
  });
  const field = root.querySelector("textarea") as HTMLTextAreaElement;
  type(field, "@mi");
  expect(root.querySelector("[role=listbox]")).not.toBeNull();
  const enter = (shiftKey: boolean) => {
    const event = new KeyboardEvent("keydown", {
      key: "Enter",
      shiftKey,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      field.dispatchEvent(event);
    });
    return event;
  };
  // Left to the browser, which writes the line break.
  expect(enter(true).defaultPrevented).toBe(false);
  expect(field.value).toBe("@mi");
  expect(enter(false).defaultPrevented).toBe(true);
  expect(field.value).toBe("@mimi ");
});
