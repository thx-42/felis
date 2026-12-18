// @vitest-environment happy-dom
import type { ProviderUsage } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import "../i18n/i18n.ts";
import { ProviderLimitsForm } from "./provider-usage.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const usage: ProviderUsage = {
  providerId: "p1",
  monthlyTokenCap: null,
  inputPricePerMillion: null,
  outputPricePerMillion: null,
  monthlyPrice: null,
  inputTokens: 100,
  outputTokens: 50,
};

type Call = { url: string; method: string | undefined; body: unknown };

function stubLimitsFetch(): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({
        url,
        method: init?.method,
        body: init?.body === undefined ? null : JSON.parse(String(init.body)),
      });
      return new Response(JSON.stringify({ providers: [], canEdit: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }),
  );
  return calls;
}

async function showForm(): Promise<HTMLElement> {
  const root = document.createElement("div");
  document.body.append(root);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  await act(async () => {
    createRoot(root).render(
      <QueryClientProvider client={client}>
        <ProviderLimitsForm
          workspaceId="ws1"
          usage={usage}
          subscription
          onDone={() => undefined}
        />
      </QueryClientProvider>,
    );
  });
  return root;
}

test("the monthly price of a subscription is sent to the limits endpoint", async () => {
  const calls = stubLimitsFetch();
  const root = await showForm();
  const label = [...root.querySelectorAll("label")].find(
    (entry) => entry.textContent === "Prix par mois ($)",
  );
  const input = document.getElementById(
    label?.htmlFor ?? "",
  ) as HTMLInputElement | null;
  expect(input).not.toBeNull();
  if (input === null) return;
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  await act(async () => {
    setValue?.call(input, "20");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const form = root.querySelector("form");
  expect(form).not.toBeNull();
  if (form === null) return;
  await act(async () => {
    form.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
  });
  await vi.waitFor(() => {
    expect(calls).toHaveLength(1);
  });
  expect(calls[0]).toEqual({
    url: "/api/workspaces/ws1/providers/p1/limits",
    method: "PUT",
    body: {
      monthlyTokenCap: null,
      inputPricePerMillion: null,
      outputPricePerMillion: null,
      monthlyPrice: 20,
    },
  });
});
