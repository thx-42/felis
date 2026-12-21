import {
  type DossierEvent,
  dossierReportSchema,
  forThemKinds,
} from "@felis/shared";
import { and, eq, sql } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { member } from "../db/schema.ts";
import { readParts } from "../documents/reading-parts.ts";
import { idle, readingRuntime } from "../documents/reading-queue.ts";
import { forgetDocument } from "../library/document-index.ts";
import { visibleEvents } from "../library/dossier-store.ts";
import { libraryTool } from "../library/library-tools.ts";
import { forRequester } from "../permissions/requester.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { send } from "./people-testing.ts";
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
async function report() {
  return dossierReportSchema.parse(
    await (await scene.server.browser.get(`${scene.base}/dossiers`)).json(),
  );
}

test("a late annex is read, copies count once and a correction survives a retry", async () => {
  scene = await readerScene();
  const { server, base, upload } = scene;
  reply(bill);
  const text = `${"X".repeat(22000)}\n${bill.evidence}`;
  await upload(server.browser, "old.txt", text);
  await idle();
  expect(scene.prompt()).toContain("5000,00 EUR");
  await upload(server.browser, "copy.txt", text);
  await idle();
  const [item] = (await report()).dossiers;
  expect(item?.balances[0]?.balance).toBe(500000);
  const where = { db: server.db, dataDir: server.dataDir, target: scene.ws };
  expect(await visibleEvents(where, "all", "2021-05-02")).toEqual([]);
  expect(await visibleEvents(where, "all", "2099-12-31")).toHaveLength(1);
  const event = item?.events[0];
  if (!event) throw Error("missing event");
  const url = `${base}/dossiers/${event.id}`;
  const correct = {
    decision: "correct",
    event: { ...bill, amountMinor: 450000 },
  };
  expect((await send(scene.leaBrowser, url, "PUT", correct)).status).toBe(403);
  expect((await send(server.browser, url, "PUT", correct)).status).toBe(204);
  expect(
    server.db.get(
      sql`SELECT count(*) AS n FROM dossier_history WHERE decision='correct' AND decided_by IS NOT NULL`,
    ),
  ).toEqual({ n: 1 });
  await send(
    server.browser,
    `${base}/documents/retry?path=${encodeURIComponent(event.path)}`,
    "POST",
  );
  await idle();
  expect((await report()).dossiers[0]?.balances[0]?.balance).toBe(450000);
  expect(
    (await send(server.browser, url, "PUT", { decision: "reject" })).status,
  ).toBe(204);
  expect((await report()).dossiers).toEqual([]);
  expect(await visibleEvents(where, "all", "2099-12-31")).toEqual([]);
});

test("restricted analytics ignore invisible invoices, even in aggregate counts", async () => {
  scene = await readerScene();
  const { server, ws, agentId, leaBrowser, leaMemberId, upload } = scene;
  const seat = server.db
    .select()
    .from(member)
    .where(and(eq(member.agentId, agentId), eq(member.workspaceId, ws)))
    .get();
  if (!seat) throw Error("missing seat");
  const where = {
    db: server.db,
    dataDir: server.dataDir,
    workspaceId: ws,
    agentMemberId: seat.id,
    registry: createSecretRegistry(),
  };
  const query = (name: string) =>
    forRequester({ memberId: leaMemberId, forThem: forThemKinds.reader }, () =>
      libraryTool(where, name, {}),
    );
  reply(bill);
  await upload(leaBrowser, "mine.txt", bill.evidence);
  await idle();
  const before = await query("cycle_metrics");
  expect(before.failed).toBe(false);
  expect((await query("dossier_timeline")).text).toContain(bill.reference);
  const other = {
    ...bill,
    reference: "PRIVATE",
    evidence: bill.evidence.replace("DEV-987", "PRIVATE"),
  };
  reply(other);
  await upload(server.browser, "private.txt", other.evidence);
  await idle();
  expect((await report()).dossiers).toHaveLength(2);
  expect(await query("cycle_metrics")).toEqual(before);
  expect((await query("query_events")).text).not.toContain("PRIVATE");
  forgetDocument(server.db, ws, "documents/private.txt");
  expect((await report()).dossiers).toHaveLength(1);
});

test("stage comparisons retain payments beyond the cohort window and exclude uncertain approvals", async () => {
  scene = await readerScene();
  const { server, ws, humanId, upload } = scene;
  const milestones = [
    "received",
    "complete",
    "requested",
    "approved",
    "payment",
  ] as const;
  const steps = milestones.map((kind, index) => ({
    ...bill,
    kind,
    date: `2021-05-0${index + 2}`,
    evidence: bill.evidence
      .replace("2021-05-01", `2021-05-0${index + 2}`)
      .replace("facture", kind === "payment" ? "payé" : kind),
    confidence: kind === "approved" ? 40 : 95,
  }));
  reply(bill, ...steps);
  await upload(
    server.browser,
    "cycle.txt",
    [bill, ...steps].map((e) => e.evidence).join("\n"),
  );
  await idle();
  const agent = server.db
    .select()
    .from(member)
    .where(and(eq(member.workspaceId, ws), eq(member.agentId, scene.agentId)))
    .get();
  if (!agent) throw Error("missing agent");
  const response = await forRequester(
    { memberId: humanId, forThem: forThemKinds.reader },
    () =>
      libraryTool(
        {
          db: server.db,
          dataDir: server.dataDir,
          workspaceId: ws,
          agentMemberId: agent.id,
          registry: createSecretRegistry(),
        },
        "cycle_metrics",
        { to: "2021-05-02", splitAt: "2021-05-03" },
      ),
  );
  expect(JSON.parse(response.text)).toMatchObject({
    comparison: {
      before: {
        count: 1,
        stages: [
          { medianDays: 1 },
          { medianDays: 1 },
          { missing: 1 },
          { missing: 1 },
        ],
      },
      after: { count: 0 },
    },
    items: [{ missing: 1 }],
  });
});

test("a resumed reading skips paid segments and invalidates them if the source changes", async () => {
  scene = await readerScene();
  const { server, ws } = scene;
  const { db, dataDir } = server;
  const path = "documents/long.txt";
  await scene.upload(server.browser, "long.txt", "Initial");
  await idle();
  const reader = readingRuntime(db)?.reader;
  if (!reader) throw Error("missing reader");
  const input = {
    db,
    dataDir,
    target: ws,
    path,
    name: "long.txt",
    text: "X".repeat(22000),
  };
  reply(bill);
  const interrupted = await readParts(
    (part) =>
      part.text.length === 20000 ? reader(part) : Promise.resolve(null),
    input,
  );
  expect(interrupted).toBeNull();
  reply();
  expect((await readParts(reader, input))?.reading.events).toEqual([bill]);
  expect(
    (await readParts(reader, { ...input, text: `${input.text}!` }))?.reading
      .events,
  ).toEqual([]);
});

test("even perfect model confidence cannot validate a partial reference or invented price", async () => {
  scene = await readerScene();
  const { server, upload } = scene;
  const evidence =
    "Maison Indigo DEV-9871 facture 2021-05-01 TTC 15 000,00 EUR";
  reply(
    { ...bill, evidence, confidence: 100 },
    { ...bill, reference: "DEV-9871", evidence, confidence: 100 },
  );
  await upload(server.browser, "suspect.txt", evidence);
  await idle();
  const result = await report();
  expect(result.dossiers.flatMap((d) => d.balances)).toEqual([]);
  expect(
    result.dossiers.flatMap((d) => d.events.map((e) => e.confirmed)),
  ).toEqual([false, false]);
});
