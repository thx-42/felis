// @vitest-environment happy-dom
import type { Project } from "@felis/shared";
import { act } from "react";
import { afterEach, expect, test } from "vitest";
import {
  buttons,
  fakeBridge,
  folder,
  gibibyte,
  mac,
  panel,
  permissions,
  show,
  waitFor,
} from "./this-mac-testing.tsx";

afterEach(() => {
  document.body.replaceChildren();
  delete window.felisDesktop;
});

test("Linux links folders without offering macOS permissions", async () => {
  const fake = fakeBridge(
    mac({
      system: {
        platform: "linux",
        version: "6.8",
        arch: "x64",
        memoryBytes: 8 * gibibyte,
      },
    }),
  );
  window.felisDesktop = fake.bridge;
  const root = await show(panel());
  await waitFor(() => buttons(root, "Relier cet ordinateur").length === 1);
  await act(async () => {
    buttons(root, "Relier cet ordinateur")[0]?.click();
  });
  await waitFor(() => root.textContent?.includes("Dossiers") ?? false);
  expect(fake.linked()).toBe(1);
  expect(root.textContent).toContain("Linux 6.8");
  expect(root.textContent).not.toContain("Enregistrement de l’écran");
});

test("a linked Mac lists the name and path of each folder", async () => {
  const fake = fakeBridge(
    mac({
      machineId: "m1",
      node: "running",
      folders: [
        folder("p1", "kumo-web", "~/Code/kumo-web"),
        folder("p2", "Factures 2026", "~/Documents/Factures 2026"),
      ],
    }),
  );
  window.felisDesktop = fake.bridge;
  const root = await show(panel());
  await waitFor(() => root.textContent?.includes("kumo-web") ?? false);
  expect(root.textContent).toContain("~/Code/kumo-web");
  expect(root.textContent).toContain("Factures 2026");
  expect(root.textContent).toContain("~/Documents/Factures 2026");
});

test("removing a folder deletes its project, then forgets the folder", async () => {
  const fake = fakeBridge(
    mac({
      machineId: "m1",
      node: "running",
      folders: [
        folder("p1", "kumo-web", "~/Code/kumo-web"),
        folder("p2", "Factures 2026", "~/Documents/Factures 2026"),
      ],
    }),
  );
  window.felisDesktop = fake.bridge;
  const confirmed = window.confirm;
  window.confirm = () => true;
  try {
    const deleted: string[] = [];
    const root = await show(
      panel({
        deleteProject: async (projectId) => {
          // The project is deleted before the folder is forgotten.
          expect(fake.forgotten).toEqual([]);
          deleted.push(projectId);
        },
      }),
    );
    await waitFor(() => buttons(root, "Retirer").length === 2);
    await act(async () => {
      buttons(root, "Retirer")[0]?.click();
    });
    await waitFor(() => fake.forgotten.length === 1);
    expect(fake.forgotten).toEqual(["p1"]);
    expect(deleted).toEqual(["p1"]);
  } finally {
    window.confirm = confirmed;
  }
});

test("with several workspaces, the folder opens in the one picked", async () => {
  const fake = fakeBridge(mac({ machineId: "m1", node: "running" }));
  window.felisDesktop = {
    ...fake.bridge,
    pickFolder: async () => ({
      ticket: "t1",
      name: "Nouveau",
      path: "~/Nouveau",
    }),
  };
  const home = { id: "w1", name: "Maison" };
  const office = { id: "w2", name: "Bureau" };
  const calls: string[] = [];
  const root = await show(
    panel({
      workspaces: [home, office],
      workspaceOf: () => office,
      createProject: async (workspaceId, body) => {
        calls.push(`create ${workspaceId} ${body.name}`);
        return { id: "p9", workspaceId } as Project;
      },
      startProject: async (workspaceId, projectId) => {
        calls.push(`start ${workspaceId} ${projectId}`);
      },
      onOpenProject: (workspaceId, projectId) => {
        calls.push(`open ${workspaceId} ${projectId}`);
      },
    }),
  );
  await waitFor(() => buttons(root, "Ouvrir un dossier").length === 1);
  await act(async () => buttons(root, "Ouvrir un dossier")[0]?.click());
  await waitFor(() => buttons(root, "Bureau").length === 1);
  // Nothing is made before the answer.
  expect(calls).toEqual([]);
  await act(async () => buttons(root, "Bureau")[0]?.click());
  await waitFor(() => calls.length === 3);
  expect(calls).toEqual([
    expect.stringMatching(/^create w2 /),
    "start w2 p9",
    "open w2 p9",
  ]);
  // The list then says where each folder is.
  await waitFor(
    () => root.querySelector("li")?.textContent?.includes("Bureau") === true,
  );
  expect(root.querySelector("li")?.textContent).toContain("Nouveau");
  expect(buttons(root, "Maison")).toHaveLength(0);
});

test("a denied screen permission offers Autoriser, which opens Settings", async () => {
  const fake = fakeBridge(
    mac({
      machineId: "m1",
      node: "running",
      permissions: permissions("denied"),
    }),
  );
  window.felisDesktop = fake.bridge;
  const root = await show(panel());
  await waitFor(
    () => root.textContent?.includes("Enregistrement de l’écran") ?? false,
  );
  const row = [...root.querySelectorAll("span")].find(
    (span) => span.textContent === "Enregistrement de l’écran",
  )?.parentElement?.parentElement;
  expect(row?.textContent).toContain("Autoriser");
  await act(async () => {
    row?.querySelector("button")?.click();
  });
  expect(fake.openPermission).toHaveBeenCalledWith("screen");
});

test("screen sessions show their outcome and length", async () => {
  const now = Date.now();
  const fake = fakeBridge(
    mac({
      machineId: "m1",
      node: "running",
      screenSessions: [
        {
          agent: "Minou",
          app: "Formulaire CAF",
          startedAt: now - 60_000,
          endedAt: now,
          outcome: "refused",
        },
        {
          agent: "Pixel",
          app: "Factures",
          startedAt: now - 240_000,
          endedAt: now,
          outcome: "ended",
        },
      ],
    }),
  );
  window.felisDesktop = fake.bridge;
  const root = await show(panel());
  await waitFor(() => root.textContent?.includes("4 min") ?? false);
  expect(root.textContent).toContain("Refusée");
  expect(root.textContent).toContain("Terminée");
});
