// A design made apart is the mockup its human's agent builds on (D-279).
import { artifactListSchema, threadSchema } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { type ScriptedStep, sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const page =
  "<!doctype html><html><head><title>Kumo</title></head><body><h1>Kumo, le thé</h1></body></html>";

test("Moka reads its human's private design from another conversation", async () => {
  const script = { current: sequenceModel([{ text: "Salut." }]) };
  server = await createSignedInApp({
    modelFactory: () => script.current.model,
  });
  const { ws, agentId } = await workspaceWithMoka(server);
  const ask = async (title: string, steps: ScriptedStep[]) => {
    const { id } = threadSchema.parse(
      await (
        await server.browser.post(`/api/agents/${agentId}/artifact-threads`, {
          title,
        })
      ).json(),
    );
    script.current = sequenceModel(steps);
    await server.browser.post(`/api/threads/${id}/messages`, {
      bodyMd: title,
    });
    await server.runs.idle();
    return script.current.prompts;
  };
  await ask("Le design", [
    {
      tool: {
        name: "begin_artifact",
        input: { title: "Kumo", kind: "design" },
      },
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
  ]);
  const listed = artifactListSchema.parse(
    await (await server.browser.get(`/api/workspaces/${ws}/artifacts`)).json(),
  ).artifacts;
  expect(listed.map((each) => each.visibility)).toEqual(["private"]);
  const prompts = await ask("L'application", [
    { tool: { name: "read_artifact", input: { artifact: listed[0]?.slug } } },
    { text: "Je reprends ta maquette." },
  ]);
  expect(JSON.stringify(prompts.at(-1))).toContain("Kumo, le thé");
});
