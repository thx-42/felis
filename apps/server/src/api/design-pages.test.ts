// A human changes the pages of a design (D-271).
import {
  artifactListSchema,
  canvasSchema,
  dmResponseSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { z } from "zod";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createSignedInApp, testOrigin } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

/** A design started by hand: one board, `board.html`, and no pages. */
async function blankDesign() {
  server = await createSignedInApp();
  const { ws, agentId } = await workspaceWithMoka(server);
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  await server.browser.post(`/api/threads/${dm.threadId}/designs`, {
    title: "Affiche",
    format: "phone",
  });
  const listed = async () => {
    const { artifacts } = artifactListSchema.parse(
      await (
        await server.browser.get(`/api/workspaces/${ws}/artifacts`)
      ).json(),
    );
    const [made] = artifacts;
    if (!made) throw new Error("No design was made");
    return made;
  };
  const { id } = await listed();
  const canvas = async () => {
    const { contentUrl } = await listed();
    const url = `${testOrigin}${contentUrl}canvas.json`;
    return canvasSchema.parse(await (await server.app.request(url)).json());
  };
  const edit = (body: object) =>
    server.browser.post(`/api/artifacts/${id}/edits`, body);
  return { canvas, edit };
}

const pages = [
  { id: "screens", name: "Écrans" },
  { id: "brand", name: "Logo" },
];
const errorSchema = z.object({ code: z.string() });

test("a layout change is a new version of the index", async () => {
  const { canvas, edit } = await blankDesign();
  const layout = { pages, moves: [{ file: "board.html", page: "brand" }] };
  expect((await edit({ version: 1, layout })).status).toBe(200);
  const saved = await canvas();
  expect(saved.pages).toEqual(pages);
  expect(saved.boards).toMatchObject([
    { file: "board.html", page: "brand", w: 390, h: 844 },
  ]);
  // Saved over an older version: refused, as notes are.
  const stale = await edit({ version: 1, layout: { pages, moves: [] } });
  expect(stale.status).toBe(409);
  expect(errorSchema.parse(await stale.json()).code).toBe("ARTIFACT_CONFLICT");
  // The page that holds the board stays.
  const removed = await edit({
    version: 2,
    layout: { pages: [pages[0]], moves: [] },
  });
  expect(removed.status).toBe(409);
  expect(errorSchema.parse(await removed.json()).code).toBe(
    "DESIGN_PAGE_NOT_EMPTY",
  );
  const unknown = await edit({
    version: 2,
    layout: { pages, moves: [{ file: "gone.html", page: "brand" }] },
  });
  expect(unknown.status).toBe(400);
  expect((await canvas()).pages).toEqual(pages);
});
