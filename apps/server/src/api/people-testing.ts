import { personCardDetailSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { newId } from "../db/id.ts";
import { member, user } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createSignedInApp } from "./testing.ts";

export type PeopleServer = Awaited<ReturnType<typeof createSignedInApp>>;
export type PeopleBrowser = Awaited<
  ReturnType<PeopleServer["signInSecondAccount"]>
>;

export const peopleBase = (ws: string) => `/api/workspaces/${ws}/people-cards`;

export function send(
  browser: PeopleBrowser,
  url: string,
  method: string,
  body?: unknown,
) {
  return browser.get(url, {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}

/** A workspace with Teo (admin), Léa (member) and Moka (agent). */
export async function peopleScene() {
  const server = await createSignedInApp();
  const { ws, humanId, agentId } = await workspaceWithMoka(server);
  const leaBrowser = await server.signInSecondAccount("lea", "Léa");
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
  return {
    server,
    ws,
    humanId,
    agentId,
    leaBrowser,
    leaMemberId,
    base: peopleBase(ws),
  };
}

export async function detailOf(
  server: PeopleServer,
  url: string,
  browser: PeopleBrowser = server.browser,
) {
  const response = await browser.get(url);
  if (response.status !== 200) throw new Error(`got ${response.status}`);
  return personCardDetailSchema.parse(await response.json());
}
