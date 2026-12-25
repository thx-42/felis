import {
  documentDetailSchema,
  personCardListSchema,
  personQuestionSchema,
  z,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { expect } from "vitest";
import { newId } from "../db/id.ts";
import { member, user } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import {
  type PeopleBrowser,
  type PeopleServer,
  send,
} from "./people-testing.ts";
import { createSignedInApp } from "./testing.ts";
import {
  pathQuery,
  type Reading,
  readingModel,
  upload,
} from "./testing-documents.ts";

export type ReaderScene = {
  server: PeopleServer;
  ws: string;
  agentId: string;
  humanId: string;
  leaBrowser: PeopleBrowser;
  leaMemberId: string;
  base: string;
  cardsBase: string;
  prompt: () => string;
  setReply: (reply: Reading) => void;
  upload: (
    browser: PeopleBrowser,
    name: string,
    text: string,
  ) => Promise<Response>;
};

export function party(
  name: string,
  kind: "person" | "company",
  data: { key: string; value: string; where: string }[] = [],
) {
  return { name, kind, data };
}

export function invoice(
  parties: Reading["parties"],
  date = "2026-11-03",
  followUp: Reading["followUp"] = null,
): Reading {
  return {
    type: "Facture",
    date,
    summary: "Une facture fournisseur.",
    data: [],
    parties,
    followUp,
  };
}

/** The first two parties, tied unsurely. */
export const withTie = (
  parties: Reading["parties"],
  relation: string,
  confidence: number,
) => ({
  ...invoice(parties),
  relations: [
    { partyId: 1, toPartyId: 2, relation, evidence: "Bail", confidence },
  ],
});

export async function readerScene(displayName = "Léa"): Promise<ReaderScene> {
  let current = readingModel(invoice([]));
  const server = await createSignedInApp({ modelFactory: () => current });
  const { ws, agentId, humanId } = await workspaceWithMoka(server);
  const leaBrowser = await server.signInSecondAccount("lea", displayName);
  const leaAccount = server.db
    .select()
    .from(user)
    .where(eq(user.handle, "lea"))
    .get();
  if (!leaAccount) throw new Error("missing account");
  const leaMemberId = newId();
  server.db
    .insert(member)
    .values({
      id: leaMemberId,
      workspaceId: ws,
      userId: leaAccount.id,
      role: "member",
      joinedAt: new Date(),
    })
    .run();
  const base = `/api/workspaces/${ws}/library`;
  const cardsBase = `/api/workspaces/${ws}/people-cards`;
  return {
    server,
    ws,
    agentId,
    humanId,
    leaBrowser,
    leaMemberId,
    base,
    cardsBase,
    prompt: () =>
      JSON.stringify(current.doGenerateCalls.map((call) => call.prompt)),
    setReply(reply) {
      current = readingModel(reply);
    },
    upload(browser, name, text) {
      return upload(
        browser,
        base,
        name,
        "text/plain",
        new TextEncoder().encode(text),
      );
    },
  };
}

export async function docDetail(
  server: PeopleServer,
  base: string,
  path: string,
) {
  return documentDetailSchema.parse(
    await (
      await server.browser.get(`${base}/documents/one?${pathQuery(path)}`)
    ).json(),
  );
}

export async function allCards(server: PeopleServer, base: string) {
  return personCardListSchema.parse(
    await (await server.browser.get(base)).json(),
  ).cards;
}

export async function createCard(
  scene: ReaderScene,
  kind: "person" | "company",
  name: string,
): Promise<{ id: string }> {
  const response = await send(scene.server.browser, scene.cardsBase, "POST", {
    kind,
    name,
  });
  expect(response.status).toBe(201);
  return z.object({ id: z.string() }).parse(await response.json());
}

export async function openQuestions(scene: ReaderScene) {
  const response = await scene.server.browser.get(
    `${scene.cardsBase}/questions`,
  );
  return z.array(personQuestionSchema).parse(await response.json());
}
