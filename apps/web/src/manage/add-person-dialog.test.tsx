// @vitest-environment happy-dom
import { defaultForThem, type Role } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { AddPersonDialog } from "./add-person-dialog.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const role: Role = {
  id: "r1",
  name: "Famille",
  color: "green",
  team: false,
  locked: false,
  chiefMemberId: null,
  rights: { workspace: false, agents: false, roles: false, rooms: false },
  chiefMay: { create: "no", update: "no", delete: "no" },
  forThem: defaultForThem,
  memberIds: [],
};

const code = {
  memberId: "m2",
  code: "482913",
  expiresAt: "2026-12-21T10:00:00.000Z",
  reach: [
    { network: "telegram", name: "Dev", accountLabel: "@felis_dev_bot" },
    { network: "whatsapp", name: "Maison", accountLabel: "+33 6 12 34 56 78" },
  ],
};

type Call = { url: string; method: string; body: unknown };

function stubFetch(calls: Call[]): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input, "http://localhost").pathname;
      const body: unknown =
        typeof init?.body === "string" ? JSON.parse(init.body) : null;
      calls.push({ url, method: init?.method ?? "GET", body });
      return new Response(JSON.stringify(code), {
        status: 201,
        headers: { "content-type": "application/json" },
      });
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
        <AddPersonDialog
          workspaceId="ws1"
          roles={[role]}
          onClose={() => undefined}
        />
      </QueryClientProvider>,
    );
  });
  return root;
}

test("adds a person and shows the code with where to write the agent", async () => {
  const calls: Call[] = [];
  const root = await show(calls);
  const input = root.querySelector<HTMLInputElement>("#add-person-name");
  expect(input).not.toBeNull();
  if (input === null) return;
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  await act(async () => {
    setValue?.call(input, "Léa Martin");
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
    expect(root.textContent).toContain("482913");
  });
  expect(calls).toEqual([
    {
      url: "/api/workspaces/ws1/people",
      method: "POST",
      body: { name: "Léa Martin", roleId: null },
    },
  ]);
  const text = root.textContent ?? "";
  expect(text).toContain("Envoie ce code à Léa Martin");
  expect(text).toContain("Telegram");
  expect(text).toContain("Dev");
  expect(text).toContain("@felis_dev_bot");
  expect(text).toContain("WhatsApp");
  expect(text).toContain("Maison");
  expect(text).toContain("+33 6 12 34 56 78");
  expect(text).toContain("Le code marche 24 heures.");
  expect(text).toContain("Copier un message prêt à envoyer");
  expect(text).toContain("Terminé");
});
