// The same name in several documents, or shared by several cards (D-302).
import { documentDetailSchema } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { idle } from "../documents/reading-queue.ts";
import { send } from "./people-testing.ts";
import {
  allCards,
  createCard,
  docDetail,
  invoice,
  openQuestions,
  party,
  type ReaderScene,
  readerScene,
} from "./testing-people-docs.ts";

let scene: ReaderScene;

afterEach(async () => {
  await idle();
  await scene?.server.cleanup();
});

test("the same doubtful name in two documents asks once and settles both", async () => {
  scene = await readerScene();
  const { server, base, cardsBase, setReply, upload } = scene;
  const teo = await createCard(scene, "person", "Teo Babou");
  const paths: string[] = [];
  for (const file of ["contrat-4.txt", "contrat-5.txt"]) {
    setReply(invoice([party("Theo BADOU", "person")]));
    const response = await upload(
      server.browser,
      file,
      `Contrat Theo BADOU, ${file}.`,
    );
    paths.push(documentDetailSchema.parse(await response.json()).path);
    await idle();
  }
  const open = await openQuestions(scene);
  expect(open).toHaveLength(1);
  const question = open[0];
  if (!question) throw new Error("missing question");
  await send(
    server.browser,
    `${cardsBase}/questions/${question.id}/answer`,
    "POST",
    { answer: "yes" },
  );
  for (const path of paths) {
    expect((await docDetail(server, base, path)).people).toEqual([
      { cardId: teo.id, name: "Teo Babou", kind: "person" },
    ]);
  }
});

test("a shared e-mail with different first names asks instead of linking", async () => {
  scene = await readerScene();
  const { server, base, cardsBase, setReply, upload } = scene;
  const alice = await createCard(scene, "person", "Alice Martin");
  await send(server.browser, `${cardsBase}/${alice.id}/facts`, "POST", {
    key: "email",
    value: "famille.martin@example.fr",
    source: "Registre",
    confidence: 95,
  });
  setReply(
    invoice([
      party("Bob Martin", "person", [
        { key: "email", value: "famille.martin@example.fr", where: "p. 1" },
      ]),
    ]),
  );
  const added = documentDetailSchema.parse(
    await (await upload(server.browser, "contrat-mail.txt", "Contrat.")).json(),
  );
  await idle();
  const { people } = await docDetail(server, base, added.path);
  expect(people).toEqual([]);
  const open = await openQuestions(scene);
  expect(open).toMatchObject([{ kind: "match", cardId: alice.id }]);
});

test("equally likely companies open a question instead of a third card", async () => {
  scene = await readerScene();
  const { server, cardsBase, setReply, upload } = scene;
  const one = await createCard(scene, "company", "Dupont Chauffage");
  const two = await createCard(scene, "company", "Chauffage Dupont");
  setReply(invoice([party("DUPONT CHAUFFAGE SARL", "company")]));
  await upload(server.browser, "facture-egalite.txt", "Facture.");
  await idle();
  expect(
    (await allCards(server, cardsBase)).filter((one) => one.kind === "company"),
  ).toHaveLength(2);
  const open = await openQuestions(scene);
  expect(open).toHaveLength(1);
  expect([one.id, two.id]).toContain(open[0]?.cardId);
});

test("no about a name two documents share creates one provisional card", async () => {
  scene = await readerScene();
  const { server, base, cardsBase, setReply, upload } = scene;
  await createCard(scene, "person", "Teo Babou");
  setReply(invoice([party("Theo BADOU", "person")]));
  const first = documentDetailSchema.parse(
    await (await upload(server.browser, "contrat-a.txt", "Contrat A.")).json(),
  );
  await idle();
  setReply(
    invoice([
      party("Theo BADOU", "person", [
        { key: "adresse", value: "3 rue des Lilas", where: "p. 1" },
      ]),
    ]),
  );
  const second = documentDetailSchema.parse(
    await (await upload(server.browser, "contrat-b.txt", "Contrat B.")).json(),
  );
  await idle();
  const open = await openQuestions(scene);
  expect(open.length).toBeGreaterThan(0);
  for (const question of open) {
    const answered = await send(
      server.browser,
      `${cardsBase}/questions/${question.id}/answer`,
      "POST",
      { answer: "no" },
    );
    expect(answered.status).toBe(200);
  }
  const created = (await allCards(server, cardsBase)).filter(
    (one) => one.name === "Theo BADOU",
  );
  expect(created).toHaveLength(1);
  const cardId = created[0]?.id;
  expect((await docDetail(server, base, first.path)).people).toEqual([
    { cardId, name: "Theo BADOU", kind: "person" },
  ]);
  expect((await docDetail(server, base, second.path)).people).toEqual([
    { cardId, name: "Theo BADOU", kind: "person" },
  ]);
});
