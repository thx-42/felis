// Name matching links obvious parties, asks about the doubtful ones, and
// applies the answer to the document and the card (D-302).
import {
  documentDetailSchema,
  personCardDetailSchema,
  personQuestionSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { idle } from "../documents/reading-queue.ts";
import { detailOf, send } from "./people-testing.ts";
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

test("a doubtful name asks a match question; yes links the document and alias", async () => {
  scene = await readerScene();
  const { server, base, cardsBase, setReply, upload } = scene;
  const teo = await createCard(scene, "person", "Teo Babou");
  setReply(
    invoice([
      party("Theo BADOU", "person", [
        { key: "email", value: "theo.badou@example.fr", where: "p. 1" },
      ]),
    ]),
  );
  const response = await upload(
    server.browser,
    "contrat-1.txt",
    "Contrat Theo BADOU.",
  );
  const added = documentDetailSchema.parse(await response.json());
  await idle();
  expect(
    (await allCards(server, cardsBase)).filter((one) => one.kind === "person"),
  ).toHaveLength(1);
  const open = await openQuestions(scene);
  expect(open).toHaveLength(1);
  const question = open[0];
  if (!question) throw new Error("missing question");
  expect(question).toMatchObject({
    kind: "match",
    cardId: teo.id,
    answer: null,
  });
  expect(question.question).toContain("« Theo BADOU », c'est Teo Babou ?");
  expect(question.question).toContain("une lettre de différence");
  const discoveries = await (
    await server.browser.get(`${base}/discoveries`)
  ).json();
  expect(discoveries).toContainEqual(
    expect.objectContaining({
      review: "match",
      questionId: question.id,
      evidence: expect.stringContaining(" bits"),
    }),
  );
  expect((await docDetail(server, base, added.path)).people).toEqual([]);
  const answered = await send(
    server.browser,
    `${cardsBase}/questions/${question.id}/answer`,
    "POST",
    { answer: "yes" },
  );
  expect(answered.status).toBe(200);
  expect(personQuestionSchema.parse(await answered.json()).answer).toBe("yes");
  expect((await docDetail(server, base, added.path)).people).toEqual([
    { cardId: teo.id, name: "Teo Babou", kind: "person" },
  ]);
  const detail = await detailOf(server, `${cardsBase}/${teo.id}`);
  expect(detail.aliases).toContainEqual({
    name: "Theo BADOU",
    confirmed: true,
  });
  expect(detail.facts).toContainEqual(
    expect.objectContaining({
      key: "email",
      value: "theo.badou@example.fr",
      confirmed: false,
    }),
  );
});

test("no on a match question creates a provisional card linked to the document", async () => {
  scene = await readerScene();
  const { server, base, cardsBase, setReply, upload } = scene;
  await createCard(scene, "person", "Teo Babou");
  setReply(
    invoice([
      party("Theo BADOU", "person", [
        { key: "adresse", value: "3 rue des Lilas", where: "p. 1" },
      ]),
    ]),
  );
  const response = await upload(
    server.browser,
    "contrat-2.txt",
    "Contrat Theo BADOU.",
  );
  const added = documentDetailSchema.parse(await response.json());
  await idle();
  const question = (await openQuestions(scene))[0];
  if (!question) throw new Error("missing question");
  const answered = await send(
    server.browser,
    `${cardsBase}/questions/${question.id}/answer`,
    "POST",
    { answer: "no" },
  );
  expect(answered.status).toBe(200);
  expect(personQuestionSchema.parse(await answered.json()).answer).toBe("no");
  const created = (await allCards(server, cardsBase)).find(
    (one) => one.name === "Theo BADOU",
  );
  expect(created).toMatchObject({
    kind: "person",
    status: "provisional",
    originDocPath: added.path,
  });
  if (!created) throw new Error("missing card");
  const detail = personCardDetailSchema.parse(
    await (await server.browser.get(`${cardsBase}/${created.id}`)).json(),
  );
  expect(detail.facts.map((one) => one.value)).toContain("3 rue des Lilas");
  expect((await docDetail(server, base, added.path)).people).toEqual([
    { cardId: created.id, name: "Theo BADOU", kind: "person" },
  ]);
  const again = await upload(server.browser, "contrat-6.txt", "Theo BADOU.");
  const next = documentDetailSchema.parse(await again.json());
  await idle();
  expect(await openQuestions(scene)).toEqual([]);
  expect((await docDetail(server, base, next.path)).people).toEqual([
    { cardId: created.id, name: "Theo BADOU", kind: "person" },
  ]);
});

test("BABOU Teo links on its own and adds an unconfirmed alias", async () => {
  scene = await readerScene();
  const { server, base, cardsBase, setReply, upload } = scene;
  const teo = await createCard(scene, "person", "Teo Babou");
  setReply(invoice([party("BABOU Teo", "person")]));
  const response = await upload(
    server.browser,
    "contrat-3.txt",
    "Contrat BABOU Teo.",
  );
  const added = documentDetailSchema.parse(await response.json());
  await idle();
  expect(
    (await allCards(server, cardsBase)).filter((one) => one.kind === "person"),
  ).toHaveLength(1);
  expect((await docDetail(server, base, added.path)).people).toEqual([
    { cardId: teo.id, name: "Teo Babou", kind: "person" },
  ]);
  const detail = await detailOf(server, `${cardsBase}/${teo.id}`);
  expect(detail.aliases).toContainEqual({
    name: "BABOU Teo",
    confirmed: false,
  });
  expect(await openQuestions(scene)).toEqual([]);
});

test("the same SIREN links a company even when the name differs", async () => {
  scene = await readerScene();
  const { server, base, cardsBase, setReply, upload } = scene;
  const dupont = await createCard(scene, "company", "Dupont Chauffage");
  const fact = await send(
    server.browser,
    `${cardsBase}/${dupont.id}/facts`,
    "POST",
    { key: "SIREN", value: "732829320", source: "Registre", confidence: 95 },
  );
  expect(fact.status).toBe(200);
  setReply(
    invoice([
      party("DUPONT SARL", "company", [
        { key: "SIREN", value: "732 829 320", where: "p. 1" },
      ]),
    ]),
  );
  const response = await upload(
    server.browser,
    "facture-siren.txt",
    "Facture DUPONT SARL.",
  );
  const added = documentDetailSchema.parse(await response.json());
  await idle();
  expect(
    (await allCards(server, cardsBase)).filter((one) => one.kind === "company"),
  ).toHaveLength(1);
  expect((await docDetail(server, base, added.path)).people).toEqual([
    { cardId: dupont.id, name: "Dupont Chauffage", kind: "company" },
  ]);
  const detail = await detailOf(server, `${cardsBase}/${dupont.id}`);
  expect(detail.aliases).toContainEqual({
    name: "DUPONT SARL",
    confirmed: false,
  });
});
