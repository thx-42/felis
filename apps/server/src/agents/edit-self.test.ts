// An agent rewrites its own text zone, never its powers; a human can undo it.
import { agentChangesSchema, dmResponseSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { agent } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { sequenceModel } from "../runs/testing.ts";
import { readAgentFile } from "./agent-store.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

test("Moka renames itself and rewrites its instructions; a human undoes it", async () => {
  let script = sequenceModel([{ text: "Salut." }]);
  server = await createSignedInApp({ modelFactory: () => script.model });
  const { ws, agentId } = await workspaceWithMoka(server);
  const filePath =
    server.db.select().from(agent).where(eq(agent.id, agentId)).get()
      ?.filePath ?? "";
  const before = await readAgentFile(filePath);
  script = sequenceModel([
    {
      tool: {
        name: "edit_self",
        input: {
          name: "Moka Chef",
          description: "Cuisinier de la maison",
          body: "Tu es Moka, chef cuisinier.",
        },
      },
    },
    { text: "C'est fait." },
  ]);
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  await server.browser.post(`/api/threads/${dm.threadId}/messages`, {
    bodyMd: "Appelle-toi Moka Chef et deviens cuisinier.",
  });
  await server.runs.idle();
  const after = await readAgentFile(filePath);
  expect(after.header.name).toBe("Moka Chef");
  expect(after.header.description).toBe("Cuisinier de la maison");
  expect(after.body).toBe("Tu es Moka, chef cuisinier.");
  expect(after.header.handle).toBe(before.header.handle);
  expect(after.header.computer).toBe(before.header.computer);
  const { changes } = agentChangesSchema.parse(
    await (
      await server.browser.get(`/api/workspaces/${ws}/agent-changes`)
    ).json(),
  );
  const [change] = changes;
  expect(change?.status).toBe("applied");
  await server.browser.post(
    `/api/workspaces/${ws}/agent-changes/${change?.id}/undo`,
    {},
  );
  expect((await readAgentFile(filePath)).header.name).toBe(before.header.name);
});
