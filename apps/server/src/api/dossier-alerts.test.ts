import type { DossierEvent } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { dossierAlert, member, message } from "../db/schema.ts";
import { keepText } from "../documents/intake.ts";
import { intakeTick } from "../documents/intake-watch.ts";
import { idle } from "../documents/reading-queue.ts";
import { intakeView, updateIntake } from "../library/intake-settings.ts";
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

test("anomalies of pieces nobody brought go to the workspace's managers only", async () => {
  scene = await readerScene();
  const { server, ws, leaMemberId } = scene;
  const { db } = server;
  updateIntake(server, ws, { ...intakeView(server, ws).config, scanner: true });
  keepText(db, ws, "scanner", "scan-a", "a.txt", bill.evidence);
  reply(bill);
  await intakeTick(server, ws);
  const owners = db
    .select({ id: member.id, role: member.role })
    .from(member)
    .all()
    .filter((m) => m.role === "owner")
    .map((m) => m.id);
  const told = db.select().from(dossierAlert).all();
  expect(told.length).toBeGreaterThan(0);
  expect(told.every((row) => owners.includes(row.memberId))).toBe(true);
  expect(told.some((row) => row.memberId === leaMemberId)).toBe(false);
  expect(alerts()).toHaveLength(1);
  reply();
  await scene.upload(scene.leaBrowser, "unrelated.txt", "Unrelated");
  await idle();
  expect(alerts()).toHaveLength(1);
});
