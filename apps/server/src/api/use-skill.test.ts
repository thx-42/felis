// An agent sees the workspace's skills and loads one (D-049).
import { createAgentResponseSchema, workspaceSchema } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { provider } from "../db/schema.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

test("the agent sees the skill list and loads one", async () => {
  let script = sequenceModel([{ text: "Salut." }]);
  server = await createSignedInApp({ modelFactory: () => script.model });
  const ws = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  ).id;
  server.db
    .insert(provider)
    .values({
      id: newId(),
      workspaceId: ws,
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(ws, "key", "sk-secret"),
    })
    .run();
  await server.browser.get(`/api/workspaces/${ws}/skills/compte-rendu`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      description: "Écrire un compte rendu de réunion",
      body: "Toujours trois parties : décisions, actions, questions.",
    }),
  });
  const created = createAgentResponseSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/agents`, {
        handle: "moka",
        name: "Moka",
        description: "",
        appearance: { hue: 240, pattern: "solid" },
        provider: "deepseek",
        model: "deepseek-chat",
        body: "Tu es Moka.",
      })
    ).json(),
  );
  await server.runs.idle();
  script = sequenceModel([
    { tool: { name: "list_skills", input: {} } },
    { tool: { name: "use_skill", input: { name: "compte-rendu" } } },
    { text: "Voici le compte rendu." },
  ]);
  await server.browser.post(`/api/threads/${created.threadId}/messages`, {
    bodyMd: "Fais le compte rendu.",
  });
  await server.runs.idle();
  expect(script.prompts[0]).toContain(
    "- compte-rendu : Écrire un compte rendu de réunion",
  );
  // The list is the tool's result, not only the line in the instructions.
  expect(script.prompts[1]).toContain('"value":"- felis :');
  expect(script.prompts[1]).toContain(
    "\\n- compte-rendu : Écrire un compte rendu de réunion",
  );
  expect(script.prompts[2]).toContain("décisions, actions, questions");
});
