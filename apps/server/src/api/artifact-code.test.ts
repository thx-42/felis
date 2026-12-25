// The code tab: a human rewrites files by hand, and each save is a version.
import { artifactSummarySchema } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { z } from "zod";
import { createArtifact } from "../artifacts/artifact-store.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const viewSchema = z.object({
  artifact: artifactSummarySchema,
  mayEdit: z.boolean(),
});

test("a save is a version, refused when another came in between", async () => {
  server = await createSignedInApp();
  const { ws } = await workspaceWithMoka(server);
  const { id } = createArtifact(server.db, {
    workspaceId: ws,
    kind: "app",
    title: "Quittances",
    visibility: "private",
    authorMemberId: null,
    threadId: null,
    ownerUserId: null,
    files: [
      { path: "index.html", content: "<h1>Loyer</h1>" },
      { path: "app.js", content: "1" },
    ],
  });
  const save = (version: number, content: string) =>
    server.browser.post(`/api/artifacts/${id}/files`, {
      version,
      files: [{ path: "app.js", content }],
    });
  expect((await save(1, "2")).status).toBe(200);
  expect((await save(1, "3")).status).toBe(409);
  const view = viewSchema.parse(
    await (await server.browser.get(`/api/artifacts/${id}`)).json(),
  );
  expect(view).toMatchObject({ mayEdit: true, artifact: { version: 2 } });
  const files = await server.browser.get(`/api/artifacts/${id}/files`);
  expect(await files.json()).toEqual({
    files: [
      { path: "app.js", content: "2" },
      { path: "index.html", content: "<h1>Loyer</h1>" },
    ],
  });
});
