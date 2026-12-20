// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { AccountClaimSection } from "./account-claim.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

type Call = { url: string; method: string; body: unknown };

const preview = {
  name: "Léa Martin",
  workspaceName: "Maison",
  roles: ["Famille"],
  networks: ["telegram", "whatsapp"],
};

function stubFetch(calls: Call[]): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input, "http://localhost").pathname;
      const body: unknown =
        typeof init?.body === "string" ? JSON.parse(init.body) : null;
      calls.push({ url, method: init?.method ?? "GET", body });
      if (url === "/api/member-claims/preview") {
        return new Response(JSON.stringify(preview), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url === "/api/member-claims") {
        return new Response(JSON.stringify({ workspaceId: "ws1" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      throw new Error(`unexpected ${url}`);
    }),
  );
}

async function show(calls: Call[]): Promise<HTMLElement> {
  stubFetch(calls);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const root = document.createElement("div");
  document.body.append(root);
  await act(async () => {
    const instance = createRoot(root);
    roots.push(instance);
    instance.render(
      <QueryClientProvider client={client}>
        <AccountClaimSection />
      </QueryClientProvider>,
    );
  });
  return root;
}

async function waitFor(check: () => boolean): Promise<void> {
  await vi.waitFor(
    async () => {
      await act(async () => undefined);
      expect(check()).toBe(true);
    },
    { timeout: 2_000, interval: 10 },
  );
}

test("a six-digit code previews the person, then claims them", async () => {
  const calls: Call[] = [];
  const root = await show(calls);
  const input = root.querySelector<HTMLInputElement>("input");
  expect(input).not.toBeNull();
  if (input === null) return;
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  await act(async () => {
    setValue?.call(input, "509312");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await waitFor(() => root.textContent?.includes("Léa Martin") ?? false);
  expect(root.textContent).toContain("Maison · Famille · Telegram, WhatsApp");
  expect(calls).toEqual([
    {
      url: "/api/member-claims/preview",
      method: "POST",
      body: { code: "509312" },
    },
  ]);
  const confirm = [...root.querySelectorAll("button")].find(
    (button) => button.textContent === "C’est moi, relier mon compte",
  );
  expect(confirm).toBeDefined();
  await act(async () => {
    confirm?.click();
  });
  await waitFor(
    () =>
      root.textContent?.includes(
        "C’est fait : ton compte est relié à cette personne.",
      ) ?? false,
  );
  expect(calls).toContainEqual({
    url: "/api/member-claims",
    method: "POST",
    body: { code: "509312" },
  });
});
