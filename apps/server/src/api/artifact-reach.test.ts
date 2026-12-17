// A design made apart is the mockup its human's agent builds on (D-279).
import {
  artifactListSchema,
  createdRoomSchema,
  threadSchema,
} from "@felis/shared";
import { and, eq, isNotNull } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { member } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { type ScriptedStep, sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const page =
  "<!doctype html><html><head><title>Kumo</title></head><body><h1>Kumo, le thé</h1></body></html>";

const design: ScriptedStep[] = [
  {
    tool: { name: "begin_artifact", input: { title: "Kumo", kind: "design" } },
  },
  {
    tool: {
      name: "create_artifact",
      input: {
        title: "Kumo",
        kind: "design",
        files: [
          {
            path: "canvas.json",
            content: JSON.stringify({
              boards: [
                {
                  file: "a.html",
                  title: "Accueil",
                  x: 0,
                  y: 0,
                  w: 800,
                  h: 600,
                },
              ],
            }),
          },
          { path: "a.html", content: page },
        ],
      },
    },
  },
  { text: "Voilà." },
];

/** Moka, and a private design its human had it make in a talk of their own. */
async function madeApart() {
  const script = { current: sequenceModel([{ text: "Salut." }]) };
  server = await createSignedInApp({
    modelFactory: () => script.current.model,
  });
  const { ws, agentId } = await workspaceWithMoka(server);
  const talk = async (title: string) =>
    threadSchema.parse(
      await (
        await server.browser.post(`/api/agents/${agentId}/artifact-threads`, {
          title,
        })
      ).json(),
    ).id;
  /** The prompts of a turn asked in this thread, or in a new talk. */
  const ask = async (title: string, steps: ScriptedStep[], where?: string) => {
    const id = where ?? (await talk(title));
    script.current = sequenceModel(steps);
    await server.browser.post(`/api/threads/${id}/messages`, {
      bodyMd: title,
    });
    await server.runs.idle();
    return script.current.prompts;
  };
  await ask("Le design", design);
  const listed = artifactListSchema.parse(
    await (await server.browser.get(`/api/workspaces/${ws}/artifacts`)).json(),
  ).artifacts;
  expect(listed.map((each) => each.visibility)).toEqual(["private"]);
  const reading: ScriptedStep[] = [
    { tool: { name: "read_artifact", input: { artifact: listed[0]?.slug } } },
    { text: "Fini." },
  ];
  return { ws, ask, reading };
}

test("Moka reads its human's private design from another of their talks", async () => {
  const { ask, reading } = await madeApart();
  const prompts = await ask("L'application", reading);
  expect(JSON.stringify(prompts.at(-1))).toContain("Kumo, le thé");
});

test("Moka keeps its human's private design out of a room", async () => {
  const { ws, ask, reading } = await madeApart();
  const moka =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.workspaceId, ws), isNotNull(member.agentId)))
      .get()?.id ?? "";
  const room = createdRoomSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/rooms`, {
        name: "Général",
        categoryId: null,
        principalAgentMemberId: moka,
      })
    ).json(),
  );
  // Everyone in the room would read what Moka says of it.
  const prompts = await ask("Montre la maquette", reading, room.threadId);
  expect(prompts).toHaveLength(2);
  expect(JSON.stringify(prompts.at(-1))).not.toContain("Kumo, le thé");
});
