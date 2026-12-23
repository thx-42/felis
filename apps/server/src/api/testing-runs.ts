import { createAgentResponseSchema, workspaceSchema } from "@felis/shared";
import { newId } from "../db/id.ts";
import { provider } from "../db/schema.ts";
import type { ModelFactory } from "../runs/model.ts";
import { scriptedModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

/** A workspace with its first agent, whose greeting has already ended. */
export async function firstAgent(model: () => ReturnType<ModelFactory>) {
  let current = () => scriptedModel(["Salut, ", "je suis Minou."]);
  const server = await createSignedInApp({ modelFactory: () => current() });
  const workspaceId = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  ).id;
  const apiKeyRef = server.vault.set(workspaceId, "key", "sk-very-secret");
  server.db
    .insert(provider)
    .values({
      id: newId(),
      workspaceId,
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef,
    })
    .run();
  const response = await server.browser.post(
    `/api/workspaces/${workspaceId}/agents`,
    {
      handle: "minou",
      name: "Minou",
      description: "Assistant",
      appearance: { hue: 24, pattern: "solid" },
      provider: "deepseek",
      model: "deepseek-chat",
      body: "Tu es Minou.",
    },
  );
  const { threadId = "" } = createAgentResponseSchema.parse(
    await response.json(),
  );
  await server.runs.idle();
  current = model as typeof current;
  return { server, workspaceId, threadId };
}
