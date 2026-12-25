// @vitest-environment happy-dom
import type { CardDetail } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { cardKey, useChangeCard } from "./board-queries.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
afterEach(() => vi.unstubAllGlobals());

const at = "2026-12-23T10:00:00.000Z";
const card = { id: "c1", title: "Trip", description: "", assignees: [] };

let change: ReturnType<typeof useChangeCard> | undefined;
function Harness() {
  change = useChangeCard("w");
  return null;
}

test("two quick clicks on a card are both kept, sent one after the other", async () => {
  const sent: unknown[] = [];
  const answer: (() => void)[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)));
      return new Promise<Response>((resolve) => {
        answer.push(() => resolve(new Response("{}", { status: 500 })));
      });
    }),
  );
  const client = new QueryClient();
  const key = cardKey("w", "c1");
  client.setQueryData(key, { ...card, updatedAt: at });
  const shown = () => client.getQueryData<CardDetail>(key)?.assignees;
  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      createElement(QueryClientProvider, { client }, createElement(Harness)),
    ),
  );
  const add = (memberId: string) =>
    act(async () =>
      change?.mutate({
        kind: "update",
        cardId: "c1",
        body: {
          assignees: [...(shown() ?? []), { kind: "member", memberId }],
        },
      }),
    );
  await add("lea");
  await add("moka");
  expect(shown()).toHaveLength(2);
  expect(sent).toHaveLength(1);
  await act(async () => answer[0]?.());
  await vi.waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]).toMatchObject({
    assignees: [{ memberId: "lea" }, { memberId: "moka" }],
  });
  await act(async () => root.unmount());
});
