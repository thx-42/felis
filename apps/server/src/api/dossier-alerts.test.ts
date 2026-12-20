import type { DossierEvent } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { message } from "../db/schema.ts";
import { idle } from "../documents/reading-queue.ts";
import {
  invoice,
  type ReaderScene,
  readerScene,
} from "./testing-people-docs.ts";

let scene: ReaderScene;
afterEach(async () => {
  await idle();
  await scene?.server.cleanup();
});

const bill: DossierEvent = {
  issuer: "Maison Indigo",
  reference: "DEV-987",
  kind: "invoice",
  date: "2021-05-01",
  amountMinor: 500000,
  currency: "EUR",
  confidence: 95,
  evidence: "Maison Indigo DEV-987 facture 2021-05-01 TTC 5000,00 EUR",
};

function reply(...events: DossierEvent[]) {
  const reading = { ...invoice([]), events };
  scene.setReply(reading);
}

function alerts() {
  return scene.server.db
    .select()
    .from(message)
    .all()
    .map((row) => row.bodyMd)
    .filter((body) => body.includes("anomalie"));
}

test("a dossier anomaly is told once to who brought the file, a new one is told too", async () => {
  scene = await readerScene();
  const { server, upload } = scene;
  reply(bill);
  await upload(server.browser, "facture.txt", bill.evidence);
  await idle();
  expect(alerts()).toEqual([
    "J’ai repéré une anomalie dans tes dossiers :\n- Réception non prouvée — Maison Indigo DEV-987",
  ]);
  reply();
  await upload(server.browser, "note.txt", "Rien de neuf");
  await idle();
  expect(alerts()).toHaveLength(1);
  const early = {
    ...bill,
    kind: "payment" as const,
    date: "2021-04-01",
    evidence: "Maison Indigo DEV-987 règlement 2021-04-01 5000,00 EUR",
  };
  reply(early);
  await upload(server.browser, "virement.txt", early.evidence);
  await idle();
  expect(alerts()).toEqual([
    expect.any(String),
    "J’ai repéré 2 anomalies dans tes dossiers :\n- Paiement avant facture — Maison Indigo DEV-987\n- Circuit incomplet — Maison Indigo DEV-987",
  ]);
});
