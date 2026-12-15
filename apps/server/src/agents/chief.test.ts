// A chief creates, changes and retires its reports; a human decides and undoes (D-085).
import {
  agentChangesSchema,
  cardSchema,
  dmResponseSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { agent, agentGroup, member, message, user } from "../db/schema.ts";
import { bossOf, createGroup, setPlace } from "../org/org-store.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { readRoleBook } from "../roles/role-book.ts";
import { type ScriptedStep, sequenceModel } from "../runs/testing.ts";
import { readAgentFile } from "./agent-store.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const asks = (name: string, input: unknown): ScriptedStep[] => [
  { tool: { name, input } },
  { text: "Fait." },
];

async function chiefMoka(steps: ScriptedStep[]) {
  let script = sequenceModel([{ text: "Salut." }]);
  server = await createSignedInApp({ modelFactory: () => script.model });
  const { ws, agentId } = await workspaceWithMoka(server);
  // A human gave Moka a team: creating asks first, changing does not.
  const team = createGroup(server.db, ws, { name: "Équipe", color: "blue" });
  setPlace(server.db, ws, seatOf("moka"), {
    reportsTo: null,
    groupId: team.id,
  });
  server.db
    .update(agentGroup)
    .set({ chiefUpdates: "alone" })
    .where(eq(agentGroup.id, team.id))
    .run();
  script = sequenceModel(steps);
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  const say = async (bodyMd: string) => {
    await server.browser.post(`/api/threads/${dm.threadId}/messages`, {
      bodyMd,
    });
    await server.runs.idle();
  };
  const changes = async () =>
    agentChangesSchema.parse(
      await (
        await server.browser.get(`/api/workspaces/${ws}/agent-changes`)
      ).json(),
    ).changes;
  const answer = (id: string, what: string) =>
    server.browser.post(
      `/api/workspaces/${ws}/agent-changes/${id}/${what}`,
      {},
    );
  return { ws, team, script, say, changes, answer };
}
const seatOf = (handle: string) =>
  server.db
    .select({ id: member.id })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(agent.handle, handle))
    .get()?.id ?? "";
async function addMember(ws: string) {
  const other = await server.signInSecondAccount();
  const userId =
    server.db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.handle, "lea"))
      .get()?.id ?? "";
  server.db
    .insert(member)
    .values({ id: "lea-seat", workspaceId: ws, userId, role: "member" })
    .run();
  return other;
}
const fileOf = async (handle: string) => {
  const row = server.db
    .select()
    .from(agent)
    .where(eq(agent.handle, handle))
    .get();
  return { row, file: row ? await readAgentFile(row.filePath) : undefined };
};
test("a report created by its chief waits for a human, then can be changed and undone", async () => {
  const { script, say, changes, answer } = await chiefMoka([
    ...asks("create_agent", {
      handle: "trad",
      name: "Traducteur",
      description: "Traduit.",
      body: "Tu traduis.",
    }),
    ...asks("update_agent", { handle: "trad", body: "Tu traduis en anglais." }),
    ...asks("update_agent", { handle: "moka", name: "Chef suprême" }),
  ]);
  await say("Crée un traducteur sous toi.");
  const [pending] = await changes();
  expect(pending).toMatchObject({
    kind: "create",
    status: "pending",
    handle: "trad",
  });
  expect((await fileOf("trad")).row).toBeUndefined();
  expect((await answer(pending?.id ?? "", "accept")).status).toBe(204);
  const created = await fileOf("trad");
  expect(created.file?.header).toMatchObject({ name: "Traducteur" });
  // It answers to its chief in the org chart, not in its file (D-131).
  expect(created.file?.header.reportsTo).toBeUndefined();
  expect(bossOf(server.db, seatOf("trad"))).toBe(seatOf("moka"));
  expect(created.file?.header.computer).toBeUndefined();

  await say("Qu'il traduise en anglais.");
  expect((await fileOf("trad")).file?.body.trim()).toBe(
    "Tu traduis en anglais.",
  );
  const [update] = await changes();
  expect(update).toMatchObject({ kind: "update", status: "applied" });
  await answer(update?.id ?? "", "undo");
  expect((await fileOf("trad")).file?.body.trim()).toBe("Tu traduis.");

  await say("Renomme-toi.");
  expect(script.prompts.at(-1)).toContain("Jamais toi");
  expect((await fileOf("moka")).file?.header.name).toBe("Moka");

  // Undoing the creation retires the report: it answers no more.
  await answer(pending?.id ?? "", "undo");
  expect((await fileOf("trad")).row?.retiredAt).toBeInstanceOf(Date);
});

test("a chief never changes a personal agent without its owner's yes, whatever its settings", async () => {
  const { ws, say, changes, answer } = await chiefMoka([
    ...asks("create_agent", {
      handle: "perso",
      name: "Perso",
      description: "À moi.",
      body: "Tu es à moi.",
    }),
    ...asks("update_agent", { handle: "perso", body: "Tu es à nous." }),
  ]);
  await say("Crée un agent.");
  await answer((await changes())[0]?.id ?? "", "accept");
  const owner = server.db.select({ id: user.id }).from(user).get()?.id ?? "";
  server.db
    .update(agent)
    .set({ ownerUserId: owner })
    .where(eq(agent.handle, "perso"))
    .run();

  await say("Change son rôle.");
  const [pending] = await changes();
  expect(pending).toMatchObject({
    kind: "update",
    status: "pending",
    personal: true,
    before: { body: "Tu es à moi." },
    after: { body: "Tu es à nous." },
  });
  expect((await fileOf("perso")).file?.body.trim()).toBe("Tu es à moi.");
  const other = await addMember(ws);
  expect(
    (
      await other.post(
        `/api/workspaces/${ws}/agent-changes/${pending?.id}/decline`,
        {},
      )
    ).status,
  ).toBe(403);

  expect((await answer(pending?.id ?? "", "accept")).status).toBe(204);
  expect((await fileOf("perso")).file?.body.trim()).toBe("Tu es à nous.");
});

test("a human without the agents right answers no workspace change", async () => {
  const { ws, say, changes } = await chiefMoka([
    ...asks("create_agent", {
      handle: "trad",
      name: "Traducteur",
      description: "Traduit.",
      body: "Tu traduis.",
    }),
    ...asks("edit_self", { name: "Moka Chef" }),
  ]);
  await say("Crée un traducteur.");
  await say("Renomme-toi.");
  const list = await changes();
  const pending = list.find(
    (change) => change.kind === "create" && change.status === "pending",
  );
  const applied = list.find(
    (change) => change.kind === "update" && change.status === "applied",
  );
  expect(pending).toBeTruthy();
  expect(applied).toBeTruthy();
  const other = await addMember(ws);
  const post = (id: string | undefined, answer: string) =>
    other.post(`/api/workspaces/${ws}/agent-changes/${id}/${answer}`, {});
  expect((await post(pending?.id, "accept")).status).toBe(403);
  expect((await post(pending?.id, "decline")).status).toBe(403);
  expect((await post(applied?.id, "undo")).status).toBe(403);
  const after = await changes();
  expect(after.find((change) => change.id === pending?.id)?.status).toBe(
    "pending",
  );
  expect((await fileOf("moka")).file?.header.name).toBe("Moka Chef");
});

test("an agent proposes a new agent on a card; the human edits it, then it exists once", async () => {
  const { ws, say } = await chiefMoka(
    asks("propose_agent", {
      handle: "veille",
      name: "Veille",
      description: "Surveille l’actualité.",
      instructions: "Tu surveilles l’actualité.",
      computer: true,
      access: "full",
    }),
  );
  await say("Propose-moi un agent de veille.");
  const thread = server.db.select().from(message).all();
  const proposal = thread.find(
    (row) => cardSchema.safeParse(row.card).data?.kind === "agent",
  );
  expect(proposal?.card).toMatchObject({ kind: "agent", handle: "veille" });
  expect((await fileOf("veille")).row).toBeUndefined();

  const apply = () =>
    server.browser.post(`/api/workspaces/${ws}/agent-cards/${proposal?.id}`, {
      handle: "veille",
      name: "Veilleur",
      description: "Surveille l’actualité.",
      instructions: "Tu surveilles l’actualité, sans bavarder.",
      appearance: { hue: 120, pattern: "solid" },
      provider: "deepseek",
      model: "deepseek-chat",
      computer: true,
      access: "ask",
    });
  const first = await apply();
  expect(first.status).toBe(201);
  const created = await fileOf("veille");
  expect(created.file?.header).toMatchObject({
    name: "Veilleur",
    computer: true,
    access: "ask",
    // Its computer comes with a browser.
    mcp: [{ server: "browser" }],
  });
  expect(created.file?.body.trim()).toBe(
    "Tu surveilles l’actualité, sans bavarder.",
  );
  expect((await apply()).status).toBe(409);
});

test("a locked team keeps its agents as they are, even from what was already asked", async () => {
  const { ws, team, say, changes, answer } = await chiefMoka([
    ...asks("create_agent", {
      handle: "trad",
      name: "Traducteur",
      description: "Traduit.",
      body: "Tu traduis.",
    }),
    ...asks("update_agent", { handle: "trad", body: "Tu inventes." }),
    ...asks("retire_agent", { handle: "trad" }),
    ...asks("edit_self", { name: "Roi" }),
  ]);
  await say("Crée un traducteur.");
  await answer((await changes())[0]?.id ?? "", "accept");
  // Made by the team's chief, it is in the team.
  expect(readRoleBook(server.db, ws).roles[0]?.memberIds).toContain(
    seatOf("trad"),
  );
  const lock = (locked: boolean) =>
    server.browser.get(`/api/workspaces/${ws}/roles/${team.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ locked }),
    });
  expect((await lock(true)).status).toBe(200);
  await say("Change-le.");
  expect((await fileOf("trad")).file?.body.trim()).toBe("Tu traduis.");
  await say("Retire-le.");
  expect((await fileOf("trad")).row?.retiredAt).toBeNull();
  await say("Renomme-toi.");
  expect((await fileOf("moka")).file?.header.name).toBe("Moka");
  // Nor does a human, the owner included, before unlocking it.
  const { row } = await fileOf("trad");
  const gone = () =>
    server.browser.get(`/api/agents/${row?.id}`, { method: "DELETE" });
  expect((await gone()).status).toBe(403);
  expect((await lock(false)).status).toBe(200);
  expect((await gone()).status).toBe(204);
});
