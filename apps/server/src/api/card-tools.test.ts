// The agent tools on people's cards: facts, notes, search, and the people
// line in a run's dynamic context (D-299).
import {
  dmResponseSchema,
  findingsCardSchema,
  personCardListSchema,
  z,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { activityEntry, member, message } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { sequenceModel } from "../runs/testing.ts";
import {
  detailOf,
  type PeopleServer,
  peopleBase,
  send,
} from "./people-testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: PeopleServer;
afterEach(() => server?.cleanup());

test.each([85, 100])("review at %i%% confidence", async (threshold) => {
  let script = sequenceModel([{ text: "Salut." }]);
  server = await createSignedInApp({ modelFactory: () => script.model });
  const { ws, humanId, agentId } = await workspaceWithMoka(server);
  const base = peopleBase(ws);
  const url = `/api/workspaces/${ws}/library/confidence`;
  await send(server.browser, url, "PUT", { threshold });
  const listed = personCardListSchema.parse(
    await (await server.browser.get(base)).json(),
  );
  const teoCard = listed.cards.find((one) => one.memberId === humanId);
  if (!teoCard) throw new Error("missing card");
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  await server.runs.idle();
  script = sequenceModel([
    {
      tool: {
        name: "people_add_fact",
        input: {
          id: teoCard.id,
          key: "métier",
          value: "ingénieur",
          source: "Teo",
          confidence: 95,
        },
      },
    },
    {
      tool: {
        name: "people_note",
        input: { id: teoCard.id, body: "Martine est la mère de Teo." },
      },
    },
    { tool: { name: "people_search", input: { query: "mère" } } },
    { tool: { name: "verify_findings", input: {} } },
    { text: "C’est noté." },
  ]);
  await server.browser.post(`/api/threads/${dm.threadId}/messages`, {
    bodyMd: "Retiens ce que je te dis sur ma mère.",
  });
  await server.runs.idle();
  expect(script.prompts[0]).toContain(
    "Personnes de cette conversation et comment les appeler ici",
  );
  expect(posted(dm.threadId)).toBe(threshold > 95);
  const lastPrompt = script.prompts.at(-1) ?? "";
  expect(lastPrompt).toContain(teoCard.id);
  expect(lastPrompt).toContain("mère");
  await checkCard(ws, agentId, `${base}/${teoCard.id}`, threshold <= 95);
});

async function checkCard(
  ws: string,
  agentId: string,
  url: string,
  confirmed: boolean,
) {
  const detail = await detailOf(server, url);
  const note = detail.notes.find((one) => one.body.includes("mère"));
  expect(note?.body).toBe("Martine est la mère de Teo.");
  const mokaMemberId = server.db
    .select()
    .from(member)
    .where(and(eq(member.agentId, agentId), eq(member.workspaceId, ws)))
    .get()?.id;
  expect(note?.authorMemberId).toBe(mokaMemberId);
  expect(detail.facts).toMatchObject([
    {
      key: "métier",
      addedByMemberId: mokaMemberId,
      confirmed,
    },
  ]);
  expect(summariesOf(mokaMemberId ?? "")).toEqual(
    expect.arrayContaining(["factAdded", "noteAdded"]),
  );
}

function summariesOf(agentMemberId: string): string[] {
  const logged = server.db
    .select()
    .from(activityEntry)
    .where(eq(activityEntry.agentMemberId, agentMemberId))
    .all();
  return z
    .array(z.object({ summaryKey: z.string() }))
    .parse(logged)
    .map((line) => line.summaryKey);
}

function posted(threadId: string) {
  return server.db
    .select()
    .from(message)
    .where(eq(message.threadId, threadId))
    .all()
    .some(
      (m) =>
        findingsCardSchema.safeParse(m.card).data?.items[0]?.value ===
        "ingénieur",
    );
}
