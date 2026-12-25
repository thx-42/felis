// Trash sweep and access rules: old notes go, strangers see nothing, paths stay inside.
import {
  createAgentResponseSchema,
  trashSchema,
  workspaceSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { purgeExpiredTrash, trashNote } from "../library/trash.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>> | undefined;

afterEach(async () => {
  await server?.cleanup();
  server = undefined;
});

function putNote(base: string, path: string, body: string) {
  return server?.browser.get(`${base}/note?path=${encodeURIComponent(path)}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ body, create: true }),
  });
}

async function newWorkspace() {
  return workspaceSchema.parse(
    await (
      await server?.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    )?.json(),
  ).id;
}

test("the periodic sweep only purges trash older than thirty days", async () => {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([{ text: "Salut." }]).model,
  });
  const ws = await newWorkspace();
  const base = `/api/workspaces/${ws}/library`;
  await putNote(base, "Ancienne", "Vieille note.");
  await putNote(base, "Récente", "Note d'hier.");
  const old = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
  await trashNote(server.dataDir, ws, "Ancienne", old);
  await server.browser.get(
    `${base}/note?path=${encodeURIComponent("Récente")}`,
    { method: "DELETE" },
  );
  const before = trashSchema.parse(
    await (await server.browser.get(`${base}/trash`)).json(),
  );
  expect(before.notes.map((note) => note.path)).toEqual([
    "Récente",
    "Ancienne",
  ]);

  // Kept without a limit until this version: the delay starts at the first sweep.
  expect(await purgeExpiredTrash(server.dataDir)).toBe(0);
  const month = 30 * 24 * 60 * 60 * 1000;
  const soon = new Date(Date.now() + month - 60_000);
  expect(await purgeExpiredTrash(server.dataDir, soon)).toBe(0);
  const later = new Date(Date.now() + month + 60_000);
  await putNote(base, "Neuve", "Supprimée depuis peu.");
  await trashNote(server.dataDir, ws, "Neuve", soon);
  expect(await purgeExpiredTrash(server.dataDir, later)).toBe(2);
  const after = trashSchema.parse(
    await (await server.browser.get(`${base}/trash`)).json(),
  );
  expect(after.notes.map((note) => note.path)).toEqual(["Neuve"]);
});

test("trash routes keep access checks and refuse traversal paths", async () => {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([{ text: "Salut." }]).model,
  });
  const { ws } = await workspaceWithMoka(server);
  const personal = createAgentResponseSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/agents`, {
        personal: true,
        handle: "pixel",
        name: "Pixel",
        description: "",
        appearance: { hue: 10, pattern: "solid" },
        provider: "deepseek",
        model: "deepseek-chat",
        body: "Tu es Pixel.",
      })
    ).json(),
  );
  const personalBase = `/api/agents/${personal.id}/library`;
  await putNote(personalBase, "Secret", "Note personnelle.");
  await putNote(`/api/workspaces/${ws}/library`, "Public", "Note d'équipe.");
  await server.browser.get(
    `${personalBase}/note?path=${encodeURIComponent("Secret")}`,
    { method: "DELETE" },
  );
  const personalTrash = trashSchema.parse(
    await (await server.browser.get(`${personalBase}/trash`)).json(),
  );
  expect(personalTrash.notes).toHaveLength(1);
  const restored = await server.browser.post(`${personalBase}/trash/restore`, {
    id: personalTrash.notes[0]?.id ?? "",
  });
  expect(restored.status).toBe(204);

  const lea = await server.signInSecondAccount();
  expect((await lea.get(`/api/workspaces/${ws}/library/trash`)).status).toBe(
    404,
  );
  expect((await lea.get(`${personalBase}/trash`)).status).toBe(404);
  expect(
    (
      await lea.post(`/api/workspaces/${ws}/library/trash/restore`, {
        id: personalTrash.notes[0]?.id ?? "",
      })
    ).status,
  ).toBe(404);

  const base = `/api/workspaces/${ws}/library`;
  expect(
    (
      await server.browser.get(
        `${base}/trash/note?id=${encodeURIComponent("../../secret.md")}`,
        { method: "DELETE" },
      )
    ).status,
  ).toBe(400);
  const bad = await server.browser.post(`${base}/trash/restore`, {
    id: "../../secret.md",
  });
  expect(bad.status).toBe(400);
});
