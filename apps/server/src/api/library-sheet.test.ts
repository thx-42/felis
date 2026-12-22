// A file's sheet: readable title a human may rename, figures by theme, each
// party's part in the file, comments by humans and agents.
import { documentDetailSchema, documentListSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { agent } from "../db/schema.ts";
import { enqueueReading, idle } from "../documents/reading-queue.ts";
import { noteDocument } from "../library/document-store.ts";
import { send } from "./people-testing.ts";
import {
  docDetail,
  invoice,
  party,
  type ReaderScene,
  readerScene,
} from "./testing-people-docs.ts";

let scene: ReaderScene;
afterEach(async () => {
  await idle();
  await scene?.server.cleanup();
});

const path = "documents/devis.txt";

function quote(title: string) {
  return {
    ...invoice([
      { ...party("MK BAT", "company"), role: "Émetteur" },
      { ...party("Kervalec", "company"), role: "Sous-traitant" },
    ]),
    title,
    type: "Devis",
    data: [
      {
        key: "Total TTC",
        value: "4 820,00 €",
        where: "p. 2",
        group: "Argent",
        highlight: true,
      },
      { key: "Numéro", value: "2026-68", where: "p. 1", group: "Le devis" },
    ],
  };
}

test("the sheet shows the agent's title, themes and parts; a human's title survives a new reading", async () => {
  scene = await readerScene();
  const { server, base, ws } = scene;
  scene.setReply(quote("Devis salle de bains"));
  await scene.upload(server.browser, "devis.txt", "Devis MK BAT.");
  await idle();
  const read = await docDetail(server, base, path);
  expect(read).toMatchObject({
    name: "devis.txt",
    title: "Devis salle de bains",
    addedBy: expect.any(String),
    data: [
      { key: "Total TTC", group: "Argent", highlight: true },
      { key: "Numéro", group: "Le devis", highlight: false },
    ],
    parties: [
      { name: "MK BAT", role: "Émetteur", cardId: expect.any(String) },
      { name: "Kervalec", role: "Sous-traitant", cardId: expect.any(String) },
    ],
  });
  const found = documentListSchema.parse(
    await (await server.browser.get(`${base}/documents?q=salle`)).json(),
  ).documents;
  expect(found.map((one) => one.title)).toEqual(["Devis salle de bains"]);

  const renamed = await send(
    server.browser,
    `${base}/documents/title`,
    "POST",
    {
      path,
      title: "Devis MK BAT",
    },
  );
  expect(renamed.status).toBe(200);
  expect(documentDetailSchema.parse(await renamed.json()).title).toBe(
    "Devis MK BAT",
  );
  scene.setReply(quote("Autre titre"));
  enqueueReading({ db: server.db, dataDir: server.dataDir }, ws, path);
  await idle();
  expect((await docDetail(server, base, path)).title).toBe("Devis MK BAT");
});

test("comments say which were written by an agent", async () => {
  scene = await readerScene();
  const { server, base, ws, agentId } = scene;
  await scene.upload(server.browser, "devis.txt", "Devis.");
  await idle();
  await send(
    server.browser,
    `${base}/documents/notes?path=${encodeURIComponent(path)}`,
    "POST",
    {
      body: "On attend le second devis.",
    },
  );
  const cat = server.db.select().from(agent).where(eq(agent.id, agentId)).get();
  if (!cat) throw new Error("missing agent");
  await noteDocument({ db: server.db, dataDir: server.dataDir }, ws, path, {
    body: "Celui-ci ne comprend pas la peinture.",
    by: cat.handle,
  });
  const notes = (await docDetail(server, base, path)).notes;
  expect(notes.map((one) => [one.body, one.agent])).toEqual([
    ["On attend le second devis.", false],
    ["Celui-ci ne comprend pas la peinture.", true],
  ]);
});
