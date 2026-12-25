import type { BoardFormat } from "@felis/shared";
import { artifactListSchema } from "@felis/shared";
import { expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { thread, user } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createBlankDesign } from "./blank-design.ts";

test("a design made of sheets of paper is listed as a document", async () => {
  const server = await createSignedInApp();
  try {
    const { ws, agentId } = await workspaceWithMoka(server);
    await server.browser.post(`/api/agents/${agentId}/dm`, {});
    const threadId = server.db.select().from(thread).get()?.id ?? "";
    const userId = server.db.select().from(user).get()?.id ?? "";
    const make = (title: string, format: BoardFormat) =>
      createBlankDesign(server.db, {
        workspaceId: ws,
        threadId,
        userId,
        title,
        format,
      });
    make("Lettre", "page");
    make("Écran", "phone");
    const { artifacts } = artifactListSchema.parse(
      await (
        await server.browser.get(`/api/workspaces/${ws}/artifacts`)
      ).json(),
    );
    expect(
      Object.fromEntries(artifacts.map((one) => [one.title, one.document])),
    ).toEqual({ Lettre: true, Écran: false });
  } finally {
    await server.cleanup();
  }
});
