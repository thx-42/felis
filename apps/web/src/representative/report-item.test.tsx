// @vitest-environment happy-dom
import { agentAppearanceSchema, type ReportItem } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { ReportLine } from "./report-item.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let mounted: Root | undefined;

afterEach(() => {
  act(() => mounted?.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const asked: ReportItem = {
  id: "i1",
  workspaceId: "w1",
  threadId: "t1",
  place: "#devis",
  text: "Camille demande si lundi 23 convient.",
  status: "asks",
  reply: "Oui, lundi 23 me va.",
  at: "2026-12-26T08:00:00.000Z",
};

async function show(decided: unknown[]): Promise<HTMLElement> {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      if (!String(input).endsWith("/api/representative/items/i1")) {
        return new Response("{}", { status: 404 });
      }
      decided.push(JSON.parse(String(init?.body)));
      return new Response(null, { status: 204 });
    }),
  );
  const agent = {
    name: "Cookie",
    handle: "cookie",
    appearance: agentAppearanceSchema.parse({ hue: 50, pattern: "solid" }),
  };
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ["/"] }),
    routeTree: createRootRoute({
      component: () => (
        <QueryClientProvider client={new QueryClient()}>
          <ReportLine item={asked} agent={agent} />
        </QueryClientProvider>
      ),
    }),
  });
  await router.load();
  const root = document.createElement("div");
  document.body.append(root);
  mounted = createRoot(root);
  await act(async () => mounted?.render(<RouterProvider router={router} />));
  return root;
}

const press = (root: HTMLElement, name: string) =>
  act(async () =>
    [...root.querySelectorAll("button")]
      .find((button) => button.textContent === name)
      ?.click(),
  );

test("the prepared reply leaves as it reads, and only when sent", async () => {
  const decided: unknown[] = [];
  const root = await show(decided);
  expect(root.querySelector("textarea")?.value).toBe("Oui, lundi 23 me va.");
  expect(decided).toEqual([]);
  await press(root, "Envoyer");
  expect(decided).toEqual([{ action: "send", text: "Oui, lundi 23 me va." }]);
});

test("keeping the matter for oneself sends nothing to anyone", async () => {
  const decided: unknown[] = [];
  await press(await show(decided), "Je m’en charge");
  expect(decided).toEqual([{ action: "mine" }]);
});
