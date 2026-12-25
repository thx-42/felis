// The notes' trash: a deleted note waits on disk, hidden from every reader.
import {
  librarySearchHitSchema,
  noteSchema,
  noteSummarySchema,
  notesGraphSchema,
  trashSchema,
  workspaceSchema,
  z,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { member } from "../db/schema.ts";
import { libraryTool } from "../library/library-tools.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>> | undefined;

afterEach(async () => {
  await server?.cleanup();
  server = undefined;
});

const notesList = z.object({ notes: z.array(noteSummarySchema) });
const hitsList = z.object({ hits: z.array(librarySearchHitSchema) });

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

function seatIn(agentId: string, workspaceId: string): string {
  if (server === undefined) throw new Error("missing server");
  const seat = server.db
    .select({ id: member.id })
    .from(member)
    .where(
      and(eq(member.agentId, agentId), eq(member.workspaceId, workspaceId)),
    )
    .get();
  if (seat === undefined) throw new Error("missing agent seat");
  return seat.id;
}

test("a trashed note leaves search, links and agent tools", async () => {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([{ text: "Salut." }]).model,
  });
  const { ws, agentId } = await workspaceWithMoka(server);
  const base = `/api/workspaces/${ws}/library`;
  await putNote(base, "Voyages/Thaïlande", "Arrivée à [[Bangkok]].");
  await putNote(base, "Voyages/Bangkok", "Capitale.");
  const listed = notesList.parse(
    await (await server.browser.get(`${base}/notes`)).json(),
  );
  expect(
    listed.notes.find((note) => note.path === "Voyages/Thaïlande")?.linkCount,
  ).toBe(1);
  const graph = notesGraphSchema.parse(
    await (await server.browser.get(`${base}/notes/graph`)).json(),
  );
  expect(graph.edges).toEqual([
    { from: "Voyages/Bangkok", to: "Voyages/Thaïlande" },
  ]);

  const removed = await server.browser.get(
    `${base}/note?path=${encodeURIComponent("Voyages/Bangkok")}`,
    { method: "DELETE" },
  );
  expect(removed.status).toBe(204);
  const trashed = trashSchema.parse(
    await (await server.browser.get(`${base}/trash`)).json(),
  );
  expect(trashed.notes).toEqual([
    expect.objectContaining({ path: "Voyages/Bangkok", title: "Bangkok" }),
  ]);
  expect(
    hitsList.parse(
      await (await server.browser.get(`${base}/search?q=capitale`)).json(),
    ).hits,
  ).toEqual([]);
  const remaining = notesList.parse(
    await (await server.browser.get(`${base}/notes`)).json(),
  );
  expect(remaining.notes).toEqual([
    expect.objectContaining({ path: "Voyages/Thaïlande", linkCount: 0 }),
  ]);
  const without = notesGraphSchema.parse(
    await (await server.browser.get(`${base}/notes/graph`)).json(),
  );
  expect(without.nodes.map((node) => node.path)).toEqual(["Voyages/Thaïlande"]);
  expect(without.edges).toEqual([]);

  const where = {
    db: server.db,
    registry: createSecretRegistry(),
    dataDir: server.dataDir,
    workspaceId: ws,
    agentMemberId: seatIn(agentId, ws),
    threadId: undefined,
  };
  expect(
    (await libraryTool(where, "search_library", { query: "capitale" })).text,
  ).not.toContain("Bangkok");
  expect(
    (await libraryTool(where, "read_note", { path: "Voyages/Bangkok" })).failed,
  ).toBe(true);
});

test("restoring a trashed note brings it back to search", async () => {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([{ text: "Salut." }]).model,
  });
  const ws = await newWorkspace();
  const base = `/api/workspaces/${ws}/library`;
  await putNote(base, "Voyages/Bangkok", "Capitale.");
  await server.browser.get(
    `${base}/note?path=${encodeURIComponent("Voyages/Bangkok")}`,
    { method: "DELETE" },
  );
  const trashed = trashSchema.parse(
    await (await server.browser.get(`${base}/trash`)).json(),
  );
  const entry = trashed.notes[0];
  if (entry === undefined) throw new Error("missing trashed note");
  const restored = await server.browser.post(`${base}/trash/restore`, {
    id: entry.id,
  });
  expect(restored.status).toBe(204);
  const back = noteSchema.parse(
    await (
      await server.browser.get(
        `${base}/note?path=${encodeURIComponent("Voyages/Bangkok")}`,
      )
    ).json(),
  );
  expect(back.body).toContain("Capitale.");
  expect(
    hitsList.parse(
      await (await server.browser.get(`${base}/search?q=capitale`)).json(),
    ).hits[0]?.path,
  ).toBe("Voyages/Bangkok");
  expect(
    trashSchema.parse(await (await server.browser.get(`${base}/trash`)).json())
      .notes,
  ).toEqual([]);
});

test("restoring never overwrites a note, permanent deletion removes the file", async () => {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([{ text: "Salut." }]).model,
  });
  const ws = await newWorkspace();
  const base = `/api/workspaces/${ws}/library`;
  await putNote(base, "Courses", "Du pain.");
  await server.browser.get(
    `${base}/note?path=${encodeURIComponent("Courses")}`,
    { method: "DELETE" },
  );
  const trashed = trashSchema.parse(
    await (await server.browser.get(`${base}/trash`)).json(),
  );
  const entry = trashed.notes[0];
  if (entry === undefined) throw new Error("missing trashed note");
  await putNote(base, "Courses", "Du lait.");

  const conflict = await server.browser.post(`${base}/trash/restore`, {
    id: entry.id,
  });
  expect(conflict.status).toBe(409);
  expect(await conflict.json()).toMatchObject({
    code: "NOTE_EXISTS",
    message: expect.stringContaining("Courses"),
  });
  const kept = noteSchema.parse(
    await (
      await server.browser.get(
        `${base}/note?path=${encodeURIComponent("Courses")}`,
      )
    ).json(),
  );
  expect(kept.body).toContain("Du lait.");
  expect(
    trashSchema.parse(await (await server.browser.get(`${base}/trash`)).json())
      .notes,
  ).toHaveLength(1);

  const purged = await server.browser.get(
    `${base}/trash/note?id=${encodeURIComponent(entry.id)}`,
    { method: "DELETE" },
  );
  expect(purged.status).toBe(204);
  expect(
    trashSchema.parse(await (await server.browser.get(`${base}/trash`)).json())
      .notes,
  ).toEqual([]);
  const gone = await server.browser.post(`${base}/trash/restore`, {
    id: entry.id,
  });
  expect(gone.status).toBe(404);
});
