// The agent that stands for its owner: what it reads, reports, prepares and sends.
import {
  representativeSchema,
  representHistorySchema,
  spacesAnswerSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { member, message } from "../db/schema.ts";
import { representedIn } from "./ask-spaces.ts";
import { representScene } from "./testing.ts";

let server: Awaited<ReturnType<typeof representScene>>["server"];
afterEach(() => server.cleanup());

async function setUp() {
  const scene = await representScene();
  server = scene.server;
  return scene;
}

const at = (minutes: number) => new Date(Date.now() + minutes * 60_000);

const waits = (text: string, message = 1) => ({
  items: [{ message, text, waits: true, urgent: false }],
});

const lastIn = (threadId: string) =>
  server.db
    .select()
    .from(message)
    .where(eq(message.threadId, threadId))
    .all()
    .at(-1);

test("nobody reads anything before the owner chose; it then reports everywhere", async () => {
  const { room, say, karimId, watch, put, agentId, report, next, read, home } =
    await setUp();
  const quotes = room("devis");
  say(quotes, karimId, "Le client Martin a accepté son devis.");
  next(
    { items: [] },
    {
      items: [
        {
          message: 1,
          text: "Devis Martin accepté",
          waits: false,
          urgent: false,
        },
      ],
    },
  );
  await watch.tick(at(5));
  expect(read).toEqual([]);
  expect((await report()).agentId).toBeNull();

  const set = representativeSchema.parse(
    await (await put("", { agentId })).json(),
  );
  expect(set.places.map((place) => place.level)).toEqual(["report", "report"]);
  await watch.tick(at(5));
  const seen = await report();
  expect(seen.homeWorkspaceId).toBe(home);
  expect(seen.spaces[1]?.items).toMatchObject([
    { text: "Devis Martin accepté", status: "news", place: "#devis" },
  ]);
  // Nothing new: the model is not asked again.
  next({ items: [] });
  await watch.tick(at(90));
  expect(read).toEqual([]);
});

test("someone else's agent, or a stranger's workspace, is refused", async () => {
  const { put, db } = await setUp();
  const moka = db
    .select({ id: member.agentId })
    .from(member)
    .all()
    .map((row) => row.id)
    .find((id) => id !== null);
  expect((await put("", { agentId: moka })).status).toBe(404);
  expect((await put(`/places/${newId()}`, { level: "answer" })).status).toBe(
    404,
  );
});

test("prepares a reply the owner sends, signed by both", async () => {
  const s = await setUp();
  await s.follow("prepare");
  const quotes = s.room("devis");
  s.say(quotes, s.karimId, "La cuisine Martin, on la livre quand ?");
  // Sure or not, a prepared reply waits for the owner.
  s.next(waits("Karim demande quand livrer"), {
    reply: "Lundi 23, avant midi.",
    sure: true,
  });
  await s.watch.tick(at(1));
  const [item] = (await s.report()).spaces[0]?.items ?? [];
  expect(item).toMatchObject({
    status: "asks",
    reply: "Lundi 23, avant midi.",
  });
  expect(lastIn(quotes)?.authorMemberId).toBe(s.karimId);

  const send = await server.browser.post(
    `/api/representative/items/${item?.id}`,
    { action: "send", text: "Lundi 23, vers 10 h." },
  );
  expect(send.status).toBe(204);
  expect(lastIn(quotes)).toMatchObject({
    authorMemberId: s.pixelId,
    forMemberId: s.ownerId,
    bodyMd: "Lundi 23, vers 10 h.",
  });
  const again = await server.browser.post(
    `/api/representative/items/${item?.id}`,
    { action: "send", text: "Encore" },
  );
  expect(again.status).toBe(409);
  const history = representHistorySchema.parse(
    await (await server.browser.get("/api/representative/history")).json(),
  );
  expect(history.items).toMatchObject([
    { status: "sent", reply: "Lundi 23, vers 10 h." },
  ]);
});

test("replies alone when it is sure, and never from a closed room", async () => {
  const s = await setUp();
  await s.follow("answer");
  const quotes = s.room("devis");
  s.say(s.room("direction", true), s.ownerId, "La marge est de 40 %.");
  s.say(s.room("planning"), s.ownerId, "Livraison Martin lundi 23.");
  s.say(quotes, s.karimId, "On livre Martin quand ?");
  s.next(waits("Karim demande quand livrer", 3), {
    reply: "Lundi 23.",
    sure: true,
  });
  await s.watch.tick(at(1));
  expect(s.read).toHaveLength(2);
  // The owner's report may tell of the closed room; the reply never draws on it.
  expect(s.read[0]).toContain("40 %");
  expect(s.read[1]).toContain("lundi 23");
  expect(s.read[1]).not.toContain("40 %");
  expect(lastIn(quotes)).toMatchObject({
    authorMemberId: s.pixelId,
    forMemberId: s.ownerId,
    bodyMd: "Lundi 23.",
  });
  expect(s.posted).toEqual([quotes]);
  // Its own reply is no news.
  s.next({ items: [] });
  await s.watch.tick(at(120));
  expect(s.read).toEqual([]);
});

test("asks its owner when it is not sure, and never answers an agent alone", async () => {
  const s = await setUp();
  await s.follow("answer");
  const quotes = s.room("devis");
  s.say(quotes, s.karimId, "Tu valides 3 000 € ?");
  s.next(waits("Karim veut un accord"), { reply: "À voir.", sure: false });
  await s.watch.tick(at(1));
  expect(lastIn(quotes)?.authorMemberId).toBe(s.karimId);
  // Another representative writes: they would answer each other for ever.
  s.db
    .update(member)
    .set({ userId: null, agentId: newId() })
    .where(eq(member.id, s.karimId))
    .run();
  s.say(quotes, s.karimId, "Alors, ce délai ?");
  s.next(waits("On attend un délai"), { reply: "Demain.", sure: true });
  await s.watch.tick(at(2));
  expect(s.read).toHaveLength(2);
  expect(lastIn(quotes)?.authorMemberId).toBe(s.karimId);
});

test("the matter is closed once the owner writes there", async () => {
  const s = await setUp();
  await s.follow("report");
  const quotes = s.room("devis");
  s.say(quotes, s.karimId, "On livre quand ?");
  s.next(waits("Karim demande quand livrer"));
  await s.watch.tick(at(5));
  expect((await s.report()).spaces[0]?.items[0]?.status).toBe("asks");
  s.say(quotes, s.ownerId, "Lundi.");
  expect((await s.report()).spaces[0]?.items[0]?.status).toBe("mine");
});

test("answers its owner across workspaces, and only in their private talk", async () => {
  const s = await setUp();
  await s.put("", { agentId: s.agentId });
  const quotes = s.room("devis");
  s.say(quotes, s.karimId, "Martin a accepté son devis.");
  s.next({
    answer: "Martin a accepté, à l’Atelier.",
    messages: ["2.1", "9.9"],
  });
  const asked = await server.browser.post("/api/representative/ask", {
    question: "Que devient Martin ?",
  });
  const answer = spacesAnswerSchema.parse(await asked.json());
  expect(answer.answer).toContain("accepté");
  expect(answer.sources).toEqual([
    { workspaceId: s.work, threadId: quotes, place: "#devis" },
  ]);
  const job = { runId: "none", agentMemberId: s.pixelId, threadId: quotes };
  expect(representedIn(s.db, job)).toBeNull();
});

test("tells its owner at once when it is urgent, unless it could settle it", async () => {
  const s = await setUp();
  await s.follow("report");
  const site = s.room("chantier");
  const urgent = {
    items: [
      {
        message: 1,
        text: "Karim a une fuite d’eau",
        waits: true,
        urgent: true,
      },
    ],
  };
  // Even with a report in the morning only.
  await s.put("", { agentId: s.agentId, rhythm: "morning" });
  s.say(site, s.karimId, "Rien de neuf.");
  s.next({ items: [] });
  await s.watch.tick(at(1));
  s.say(site, s.karimId, "Fuite d’eau, je coupe où ?");
  s.next(urgent);
  await s.watch.tick(at(3));
  expect(s.alerts).toEqual([
    [s.userId, site, "Urgent, dans #chantier", "Karim a une fuite d’eau"],
  ]);

  await s.follow("answer");
  s.say(site, s.karimId, "Et la vanne ?");
  s.next(urgent, { reply: "Derrière la porte.", sure: true });
  await s.watch.tick(at(5));
  expect(lastIn(site)?.bodyMd).toBe("Derrière la porte.");
  expect(s.alerts).toHaveLength(1);

  await s.put("", { agentId: s.agentId, alerts: false });
  await s.follow("report");
  s.say(site, s.karimId, "Ça déborde !");
  s.next(urgent);
  await s.watch.tick(at(7));
  expect(s.alerts).toHaveLength(1);
});
