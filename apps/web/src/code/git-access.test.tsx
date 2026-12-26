// @vitest-environment happy-dom
import type { GitAccessAskView, Project } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { GitAccess } from "./git-access.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let unmount = () => {};
afterEach(() => {
  act(() => unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const ask = (askId: string, minute: number): GitAccessAskView => ({
  askId,
  host: "github.com",
  path: "moka/site.git",
  command: `git push ${askId}`,
  askedAt: `2026-12-26T10:0${minute}:00.000Z`,
  keyName: "GitHub",
});

test("a push waiting in the terminal is allowed from the project", async () => {
  let asks = [ask("late", 2), ask("early", 1)];
  const said: unknown[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method !== "POST") return Response.json({ asks });
    const askId = url.split("/").at(-1) ?? "";
    said.push([askId, JSON.parse(String(init.body))]);
    asks = asks.filter((one) => one.askId !== askId);
    return new Response(null, { status: 204 });
  });
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  unmount = () => root.unmount();
  const project = { id: "p1", state: "running" } as Project;
  const seen = (text: string) =>
    vi.waitFor(async () => {
      await act(async () => undefined);
      expect(host.textContent).toContain(text);
    });
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <GitAccess workspaceId="w1" project={project} />
      </QueryClientProvider>,
    ),
  );
  await seen("git push early");
  await act(async () => host.querySelector<HTMLElement>(".m-go")?.click());
  await seen("git push late");
  expect(said).toEqual([["early", { allow: true }]]);
});
