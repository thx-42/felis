// Creation mode (D-125): say it, announce it, then create; a broken page goes back to fix.
import { artifactSummarySchema, dmResponseSchema } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { z } from "zod";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { type ScriptedStep, sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const files = [
  {
    path: "index.html",
    content: "<!doctype html><title>Visas</title><body><h1>Visas</h1></body>",
  },
];
const create: ScriptedStep = {
  tool: { name: "create_artifact", input: { title: "Visas", files } },
};
const begin = (text?: string, announce?: string): ScriptedStep => ({
  ...(text === undefined ? {} : { text }),
  tool: {
    name: "begin_artifact",
    input: {
      title: "Visas",
      plan: "Un tableau des visas.",
      ...(announce === undefined ? {} : { announce }),
    },
  },
});

async function inDm() {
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
      bodyMd: "Une app des visas.",
    });
    await server.runs.idle();
    return JSON.stringify(script.current.prompts);
  };
  const made = async () =>
    z
      .object({ artifacts: z.array(artifactSummarySchema) })
      .parse(
        await (
          await server.browser.get(`/api/workspaces/${ws}/artifacts`)
        ).json(),
      ).artifacts;
  const messages = async () =>
    JSON.stringify(
      await (
        await server.browser.get(`/api/threads/${dm.threadId}/messages`)
      ).json(),
    );
  return { say, made, script, messages };
}

test("Moka announces creation mode, then creates, even in a later turn", async () => {
  const { say, made, messages } = await inDm();
  // Straight to the page: refused, the model is told to announce first.
  expect(await say([create, { text: "ok" }])).toContain(
    "Appelle d'abord begin_artifact",
  );
  expect(await made()).toEqual([]);
  // Nothing said yet: the announcement given to the tool is posted for it.
  const prompts = await say([
    begin(undefined, "Je te fais un tableau."),
    { text: "Je m'y mets." },
  ]);
  // The rules of a good page come back with creation mode.
  expect(prompts).toContain("Tu es en mode création d'artefact");
  expect(prompts).not.toContain("Tu fais un design");
  expect(await messages()).toContain("Je te fais un tableau.");
  // A later turn of the same conversation creates without announcing again.
  await say([create, { text: "Voilà." }]);
  expect((await made()).map((artifact) => artifact.title)).toEqual(["Visas"]);
});

test("a design also gets the design guide: tokens, tweaks, variants", async () => {
  const { say } = await inDm();
  const prompts = await say([
    {
      text: "Je te dessine ça.",
      tool: {
        name: "begin_artifact",
        input: { title: "Kumo", kind: "design", plan: "Deux plans." },
      },
    },
    { text: "Je m'y mets." },
  ]);
  expect(prompts).toContain("Tu fais un design");
  expect(prompts).toContain("tokens.css");
});

test("what broke in a human's browser goes to Moka to fix", async () => {
  const { say, made, script } = await inDm();
  await say([begin("Je te fais ça."), create, { text: "Voilà." }]);
  const [artifact] = await made();
  if (!artifact) throw new Error("Moka made nothing");
  script.current = sequenceModel([{ text: "Je corrige." }]);
  const sent = await server.browser.post(
    `/api/artifacts/${artifact.id}/problems`,
    {
      version: 1,
      problems: ["ReferenceError: Globe is not defined (index.html:12)"],
    },
  );
  expect(sent.status).toBe(204);
  await server.runs.idle();
  expect(JSON.stringify(script.current.prompts)).toContain(
    "Globe is not defined",
  );
});

test("creation mode lifts the 30-step cap of a turn", async () => {
  const { say, messages } = await inDm();
  const list: ScriptedStep = { tool: { name: "list_artifacts", input: {} } };
  const looks = Array.from({ length: 31 }, () => list);
  await say([...looks, { text: "Fini sans mode." }]);
  expect(await messages()).toContain("Arrêté après 30 étapes");
  await say([begin(), ...looks, { text: "Fini en mode création." }]);
  expect(await messages()).toContain("Fini en mode création.");
});
