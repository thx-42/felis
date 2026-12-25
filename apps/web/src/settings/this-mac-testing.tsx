import type {
  ChosenFolder,
  FelisDesktop,
  Project,
  ThisMac,
} from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, vi } from "vitest";
import { quietBridge } from "../desktop/testing.ts";
import { ThisMacPanel } from "./this-mac-page.tsx";
import type { MacProjects } from "./this-mac-projects.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

export const gibibyte = 1024 ** 3;

export function mac(overrides: Partial<ThisMac> = {}): ThisMac {
  return {
    appVersion: "1.4.0",
    computerName: "MacBook Air de Teo",
    system: { version: "27.2", arch: "arm64", memoryBytes: 8 * gibibyte },
    machineId: null,
    openAtLogin: true,
    node: "off",
    folders: [],
    permissions: {
      microphone: "granted",
      screen: "granted",
      accessibility: "granted",
    },
    screenSessions: [],
    ...overrides,
  };
}

export function folder(
  projectId: string,
  name: string,
  path: string,
): ChosenFolder {
  return { projectId, name, path };
}

export function permissions(screen: ThisMac["permissions"]["screen"]) {
  return { microphone: "granted", screen, accessibility: "granted" } as const;
}

export function fakeBridge(initial: ThisMac) {
  let current = initial;
  const listeners = new Set<(mac: ThisMac) => void>();
  const forgotten: string[] = [];
  const openPermission = vi.fn(
    async (_kind: Parameters<FelisDesktop["openPermission"]>[0]) => undefined,
  );
  let links = 0;
  const publish = (next: ThisMac) => {
    current = next;
    for (const listener of listeners) listener(next);
  };
  const bridge: FelisDesktop = {
    ...quietBridge(),
    thisMac: async () => current,
    link: async () => {
      links += 1;
      publish({ ...current, machineId: "m1", node: "running" });
      return current;
    },
    attachFolder: async (_ticket, projectId) => {
      publish({
        ...current,
        folders: [
          ...current.folders,
          folder(projectId, "Nouveau", "~/Nouveau"),
        ],
      });
      return current;
    },
    forgetFolder: async (projectId) => {
      forgotten.push(projectId);
      publish({
        ...current,
        folders: current.folders.filter(
          (entry) => entry.projectId !== projectId,
        ),
      });
      return current;
    },
    openPermission,
    onChange: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  return { bridge, forgotten, openPermission, linked: () => links };
}

const unusableProject = async (): Promise<Project> => {
  throw new Error("no project here");
};

export async function show(node: ReactNode): Promise<HTMLElement> {
  const root = document.createElement("div");
  document.body.append(root);
  await act(async () => {
    createRoot(root).render(
      <QueryClientProvider
        client={
          new QueryClient({
            defaultOptions: { queries: { retry: false } },
          })
        }
      >
        {node}
      </QueryClientProvider>,
    );
  });
  return root;
}

export function buttons(root: HTMLElement, label: string): HTMLButtonElement[] {
  return [...root.querySelectorAll("button")].filter(
    (button) => button.textContent === label,
  );
}

export function panel(projects: Partial<MacProjects> = {}): ReactNode {
  return (
    <ThisMacPanel
      projects={{
        workspaces: [{ id: "w1", name: "Maison" }],
        workspaceOf: () => ({ id: "w1", name: "Maison" }),
        createProject: unusableProject,
        deleteProject: async () => undefined,
        startProject: async () => undefined,
        onOpenProject: () => undefined,
        ...projects,
      }}
    />
  );
}

export async function waitFor(check: () => boolean): Promise<void> {
  await vi.waitFor(
    async () => {
      await act(async () => undefined);
      expect(check()).toBe(true);
    },
    { timeout: 2_000, interval: 10 },
  );
}
