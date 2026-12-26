// A representative on the computers of the workspaces it follows (D-430).
import { defaultForThem, groupColors } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { readAgentFile, writeAgentFile } from "../agents/agent-store.ts";
import { listComputers } from "../api/workspace-computers.ts";
import { newId } from "../db/id.ts";
import { agent, agentGroup, member, roleMember } from "../db/schema.ts";
import { representScene } from "../representative/testing.ts";
import type { SpawnerLink } from "./link.ts";
import { addComputer } from "./rows.ts";
import { createComputers } from "./service.ts";

let s: Awaited<ReturnType<typeof representScene>>;
let computers: ReturnType<typeof createComputers>;
let atHome: string;
let theirs: string;

beforeEach(async () => {
  s = await representScene();
  const { db } = s;
  const found = db.select().from(agent).where(eq(agent.id, s.agentId)).get();
  const file = await readAgentFile(found?.filePath ?? "");
  const header = { ...file.header, computer: true as const };
  await writeAgentFile(found?.filePath ?? "", { ...file, header });
  atHome =
    db
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.agentId, s.agentId), eq(member.workspaceId, s.home)))
      .get()?.id ?? "";
  theirs = addComputer(db, s.work);
  // A spawner that answers with the computer it ran the command on.
  const link = {
    request: async (asked: { type: string; computerId: string }) =>
      asked.type === "exec"
        ? { exitCode: 0, stdout: asked.computerId }
        : { state: "running" },
  } as unknown as SpawnerLink;
  computers = createComputers({ db, link, notify: () => {}, graceMs: 0 });
});
afterEach(() => s.server.cleanup());

const exec = async (memberId: string) =>
  (await computers.access.exec(memberId, { command: "ls", timeoutMs: 1000 }))
    .stdout;
const works = () =>
  s.db
    .update(agent)
    .set({ worksIn: [s.work] })
    .where(eq(agent.id, s.agentId))
    .run();
const computersOn = (on: boolean) =>
  s.put("", { agentId: s.agentId, computers: on });

test("works on the workspace's computer once its owner lets it, its own apart", async () => {
  await computersOn(true);
  // Its owner has not let it use its tools there.
  await expect(exec(s.pixelId)).rejects.toThrow();
  works();
  expect(await exec(s.pixelId)).toBe(theirs);
  const own = await exec(atHome);
  expect(own).not.toBe(theirs);
  // Each turn gives back its own computer only.
  computers.turnEnded(s.pixelId);
  expect(computers.leases.heldBy(s.pixelId)).toBeUndefined();
  expect(computers.leases.heldBy(atHome)).toBe(own);

  await s.put(`/places/${s.work}`, { level: "none" });
  expect(await exec(s.pixelId)).toBe(own);
  await s.put(`/places/${s.work}`, { level: "report" });
  expect(await exec(s.pixelId)).toBe(theirs);
  // Turned off while it works there: the place is given back all the same.
  await computersOn(false);
  computers.turnEnded(s.pixelId);
  expect(computers.leases.heldBy(s.pixelId)).toBeUndefined();
  expect(await exec(s.pixelId)).toBe(own);
});

test("only its owner sees it on the workspace's computer", async () => {
  works();
  await computersOn(true);
  const seen = async (userId: string) =>
    (
      await listComputers(s.db, computers, { userId, workspaceId: s.work })
    ).computers[0]?.agents.map((one) => one.agentId);
  expect(await seen(s.userId)).toEqual([s.agentId]);
  expect(await seen("karim")).toEqual([]);
});

test("never gets a computer its owner has no right to", async () => {
  works();
  await computersOn(true);
  const role = newId();
  s.db
    .update(member)
    .set({ role: "member" })
    .where(eq(member.id, s.ownerId))
    .run();
  s.db
    .insert(agentGroup)
    .values({
      id: role,
      workspaceId: s.work,
      name: "Équipe",
      color: groupColors[0],
      team: false,
      position: 0,
      createdAt: new Date(),
    })
    .run();
  s.db.insert(roleMember).values({ roleId: role, memberId: s.ownerId }).run();
  for (const [computer, lent] of [
    ["n", false],
    ["a", false],
    ["y", true],
  ] as const) {
    s.db
      .update(agentGroup)
      .set({ forThem: { ...defaultForThem, computer } })
      .where(eq(agentGroup.id, role))
      .run();
    expect((await exec(s.pixelId)) === theirs).toBe(lent);
  }
});
