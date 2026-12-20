// A personal agent owns its own library, independent of any workspace (D-290).
import {
  createAgentResponseSchema,
  dmResponseSchema,
  libraryGraphSchema,
  librarySearchHitSchema,
  noteSchema,
  noteSummarySchema,
  sidebarSchema,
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

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const notesList = z.object({ notes: z.array(noteSummarySchema) });
const hitsList = z.object({ hits: z.array(librarySearchHitSchema) });

function memberIn(agentId: string, workspaceId: string): string {
  const row = server.db
    .select({ id: member.id })
    .from(member)
    .where(
      and(eq(member.agentId, agentId), eq(member.workspaceId, workspaceId)),
    )
    .get();
  if (!row) throw new Error("no seat");
  return row.id;
}

async function setUp() {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([{ text: "Salut." }]).model,
  });
  const { ws: home, agentId: mokaId } = await workspaceWithMoka(server);
  const pixelRes = await server.browser.post(`/api/workspaces/${home}/agents`, {
    personal: true,
    handle: "pixel",
    name: "Pixel",
    description: "",
    appearance: { hue: 10, pattern: "solid" },
    provider: "deepseek",
    model: "deepseek-chat",
    body: "Tu es Pixel.",
  });
  const { id: pixelId } = createAgentResponseSchema.parse(
    await pixelRes.json(),
  );
  const other = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Bureau",
        icon: "B",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  ).id;
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${pixelId}/dm`, {})).json(),
  );
  return { home, other, mokaId, pixelId, dmThreadId: dm.threadId };
}

async function putNote(base: string, path: string, body: string) {
  return server.browser.get(`${base}/note?path=${encodeURIComponent(path)}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ body, create: true }),
  });
}

test("personal agent library CRUD, search, graph and isolation from workspaces", async () => {
  const { home, mokaId, pixelId } = await setUp();
  const base = `/api/agents/${pixelId}/library`;
  expect(
    (await server.browser.get(`/api/agents/${mokaId}/library/notes`)).status,
  ).toBe(404);
  expect(
    (await putNote(base, "Journal", "Voir [[Idées]] pour la suite.")).status,
  ).toBe(200);
  expect(
    (await putNote(base, "Idées", "Recette de ramen maison.")).status,
  ).toBe(200);

  const wsNotes = notesList.parse(
    await (
      await server.browser.get(`/api/workspaces/${home}/library/notes`)
    ).json(),
  );
  expect(wsNotes.notes).toEqual([]);

  const hits = hitsList.parse(
    await (await server.browser.get(`${base}/search?q=ramen`)).json(),
  );
  expect(hits.hits.map((hit) => hit.path)).toEqual(["Idées"]);

  const noteB = noteSchema.parse(
    await (await server.browser.get(`${base}/note?path=Id%C3%A9es`)).json(),
  );
  expect(noteB.backlinks.map((b) => b.path)).toEqual(["Journal"]);
  const graph = libraryGraphSchema.parse(
    await (await server.browser.get(`${base}/graph?path=Id%C3%A9es`)).json(),
  );
  expect(graph.edges).toHaveLength(1);

  expect(
    (
      await server.browser.post(`${base}/rename`, {
        from: "Idées",
        to: "Recettes/Ramen",
      })
    ).status,
  ).toBe(204);
  const noteA = noteSchema.parse(
    await (await server.browser.get(`${base}/note?path=Journal`)).json(),
  );
  expect(noteA.body).toContain("[[Ramen]]");

  expect(
    (
      await server.browser.get(`${base}/note?path=Journal`, {
        method: "DELETE",
      })
    ).status,
  ).toBe(204);
  const remaining = notesList.parse(
    await (await server.browser.get(`${base}/notes`)).json(),
  );
  expect(remaining.notes.map((note) => note.path)).toEqual(["Recettes/Ramen"]);
});

test("library tools use the personal library in private DM and workspace library in rooms", async () => {
  const { home, other, pixelId, dmThreadId } = await setUp();
  const atHome = memberIn(pixelId, home);
  const away = memberIn(pixelId, other);
  const inDm = {
    db: server.db,
    registry: createSecretRegistry(),
    dataDir: server.dataDir,
    workspaceId: home,
    agentMemberId: atHome,
    threadId: dmThreadId,
  };

  expect(
    (
      await libraryTool(inDm, "write_note", {
        path: "Perso",
        content: "Code secret personnel 9912.",
      })
    ).failed,
  ).toBe(false);
  expect(
    (await libraryTool(inDm, "read_note", { path: "Perso" })).text,
  ).toContain("9912");

  const sidebar = sidebarSchema.parse(
    await (await server.browser.get(`/api/workspaces/${other}/sidebar`)).json(),
  );
  const inRoom = {
    db: server.db,
    registry: createSecretRegistry(),
    dataDir: server.dataDir,
    workspaceId: other,
    agentMemberId: away,
    threadId: sidebar.rooms[0]?.mainThreadId,
  };
  expect(
    (await libraryTool(inRoom, "search_library", { query: "9912" })).text,
  ).not.toContain("9912");
  expect(
    (
      await libraryTool(inRoom, "write_note", {
        path: "Projet",
        content: "Note d'équipe.",
      })
    ).failed,
  ).toBe(false);

  const listed = await libraryTool(inDm, "search_library", { query: "" });
  expect(listed.text).toContain("Perso");
  expect(listed.text).not.toContain("Projet");
});
