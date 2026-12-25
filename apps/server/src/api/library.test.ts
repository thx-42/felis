// The second brain: an agent writes linked notes, a human reads and edits them.
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import {
  dmResponseSchema,
  libraryGraphSchema,
  noteSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { type ScriptedStep, sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

async function withMoka() {
  const script = { current: sequenceModel([{ text: "Salut." }]) };
  server = await createSignedInApp({
    modelFactory: () => script.current.model,
  });
  const { ws, agentId } = await workspaceWithMoka(server);
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  const say = async (steps: ScriptedStep[]) => {
    script.current = sequenceModel(steps);
    await server.browser.post(`/api/threads/${dm.threadId}/messages`, {
      bodyMd: "Vas-y.",
    });
    await server.runs.idle();
    return script.current.prompts;
  };
  const base = `/api/workspaces/${ws}/library`;
  const note = async (path: string) =>
    noteSchema.parse(
      await (
        await server.browser.get(
          `${base}/note?path=${encodeURIComponent(path)}`,
        )
      ).json(),
    );
  return { ws, say, base, note };
}

const write = (path: string, content: string, mode?: string): ScriptedStep => ({
  tool: { name: "write_note", input: { path, content, ...(mode && { mode }) } },
});

test("Moka writes linked notes, appends, finds them, and trashes one", async () => {
  const { say, note, ws } = await withMoka();
  await say([
    write("Voyages/Thaïlande", "Arrivée à [[Bangkok]]."),
    { text: "ok" },
  ]);
  await say([write("Voyages/Bangkok", "Capitale."), { text: "ok" }]);
  await say([write("Voyages/Bangkok", "Métro BTS.", "append"), { text: "ok" }]);
  const bangkok = await note("Voyages/Bangkok");
  expect(bangkok.body).toContain("Capitale.");
  expect(bangkok.body).toContain("Métro BTS.");
  expect(bangkok.modifiedBy).toBe("moka");
  expect(bangkok.backlinks.map((entry) => entry.path)).toEqual([
    "Voyages/Thaïlande",
  ]);
  const found = await say([
    { tool: { name: "search_library", input: { query: "metro" } } },
    { text: "ok" },
  ]);
  expect(found[1]).toContain("Voyages/Bangkok");
  await say([
    { tool: { name: "delete_note", input: { path: "Voyages/Bangkok" } } },
    { text: "ok" },
  ]);
  const trash = await readdir(
    join(server.dataDir, "workspaces", ws, "library", ".trash", "Voyages"),
  );
  expect(trash.some((name) => name.startsWith("Bangkok "))).toBe(true);
});

test("a human writes, renames (links follow), searches and sees the graph", async () => {
  const { base, note } = await withMoka();
  const put = (path: string, body: string) =>
    server.browser.get(`${base}/note?path=${encodeURIComponent(path)}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body }),
    });
  await put("Journal", "Voir [[Bangkok]].");
  await put("Bangkok", "Ville.");
  expect((await note("Bangkok")).modifiedBy).toBe("teo");
  const graph = libraryGraphSchema.parse(
    await (await server.browser.get(`${base}/graph?path=Bangkok`)).json(),
  );
  expect(graph.edges).toContainEqual({ from: "Journal", to: "Bangkok" });
  const renamed = await server.browser.post(`${base}/rename`, {
    from: "Bangkok",
    to: "Krung Thep",
  });
  expect(renamed.status).toBe(204);
  expect((await note("Journal")).body).toContain("[[Krung Thep]]");
  const outside = await server.browser.get(
    `${base}/note?path=${encodeURIComponent("../../secret")}`,
  );
  expect(outside.status).toBe(400);
  const search = await (
    await server.browser.get(`${base}/search?q=ville`)
  ).json();
  expect(JSON.stringify(search)).toContain("Krung Thep");
});

test("creating a note or a skill never replaces one of the same name", async () => {
  const { base, note, ws } = await withMoka();
  const put = (path: string, body: unknown) =>
    server.browser.get(path, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const url = `${base}/note?path=Courses`;
  const create = { body: "", create: true };
  expect((await put(url, create)).status).toBe(200);
  await put(url, { body: "Du pain." });

  const again = await put(url, create);
  expect(again.status).toBe(409);
  expect((await note("Courses")).body).toContain("Du pain.");

  const skill = `/api/workspaces/${ws}/skills/courses`;
  const input = { description: "Faire les courses", body: "Du pain." };
  await put(skill, { ...input, create: true });
  const replaced = await put(skill, {
    ...input,
    body: "",
    create: true,
  });
  expect(replaced.status).toBe(409);
});

test("a text edited from an older version replaces neither a note nor a skill", async () => {
  const { base, note, ws, say } = await withMoka();
  const put = (path: string, body: unknown) =>
    server.browser.get(path, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const url = `${base}/note?path=Courses`;
  await put(url, { body: "Du pain." });
  const { updatedAt: unchangedSince } = await note("Courses");
  await say([write("Courses", "Du lait.", "append"), { text: "ok" }]);
  const late = await put(url, { body: "Du riz.", unchangedSince });
  expect(late.status).toBe(409);
  const now = await note("Courses");
  expect(now.body).toContain("Du lait.");
  const good = { body: "Du riz.", unchangedSince: now.updatedAt };
  expect((await put(url, good)).status).toBe(200);

  const skill = `/api/workspaces/${ws}/skills/courses`;
  const before = { description: "Faire les courses", body: "Du pain." };
  await put(skill, before);
  const change = { ...before, body: "Du lait.", before };
  expect((await put(skill, change)).status).toBe(200);
  expect((await put(skill, { ...change, body: "Du riz." })).status).toBe(409);
});
