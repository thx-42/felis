// @vitest-environment happy-dom
import type { Machine } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { MachinesPage } from "./machines-page.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const gibibyte = 1024 ** 3;

function machine(overrides: Partial<Machine>): Machine {
  return {
    id: "local",
    name: "Ce serveur",
    kind: "local",
    state: "online",
    description: {
      os: "Docker Desktop",
      arch: "aarch64",
      cpus: 8,
      memoryBytes: 4 * gibibyte,
      diskBytes: 200 * gibibyte,
      dockerVersion: "29.9.2",
      gvisor: false,
      lanIsolated: true,
      isolation: "container",
    },
    usage: null,
    host: null,
    port: null,
    username: null,
    hostKeyFingerprint: null,
    workspaceId: null,
    reservedMemoryBytes: 0,
    vmAccountId: null,
    vmKind: null,
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

const docker = machine({ state: "offline" });
const mac = machine({
  id: "mac-1",
  name: "Teos-MacBook-Air",
  kind: "device",
  description: {
    os: "Darwin 27.2.0",
    arch: "arm64",
    cpus: 8,
    memoryBytes: 8 * gibibyte,
    diskBytes: 200 * gibibyte,
    dockerVersion: "",
    gvisor: false,
    lanIsolated: false,
    isolation: "folder",
  },
});

async function show(hostDeviceId: string | null): Promise<HTMLElement> {
  const body = { machines: [docker, mac], hostDeviceId };
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })),
  );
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
        <MachinesPage />
      </QueryClientProvider>,
    );
  });
  await vi.waitFor(async () => {
    await act(async () => undefined);
    expect(root.textContent).toContain("29.9.2");
  });
  return root;
}

const titles = (root: HTMLElement) =>
  ["Ce Mac", "Ce serveur", "Teos-MacBook-Air"].filter((name) =>
    [...root.querySelectorAll(".m-tx")].some((line) =>
      line.textContent?.startsWith(name),
    ),
  );

test("on the Mac app, the server's Docker and the linked Mac are one card, Ce Mac", async () => {
  const root = await show("mac-1");
  expect(titles(root)).toEqual(["Ce Mac"]);
  const ways = [...root.querySelectorAll("[data-way]")].map((way) => [
    way.getAttribute("data-way"),
    way.textContent,
  ]);
  expect(ways).toEqual([
    ["docker", "Isolé, avec DockerHors ligne"],
    ["folders", "Dans tes dossiersEn ligne"],
  ]);
  expect(root.textContent).toContain("Docker 29.9.2");
});

test("elsewhere, this server and a linked computer stay two machines", async () => {
  const root = await show(null);
  expect(titles(root)).toEqual(["Ce serveur", "Teos-MacBook-Air"]);
  expect(root.querySelector("[data-way]")).toBeNull();
});
