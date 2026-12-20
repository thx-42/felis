import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import {
  agent,
  gatewayLink,
  handle,
  member,
  run,
  toolCall,
  user,
  workspace,
} from "../db/schema.ts";

export type Ids = {
  ws: string;
  ownerUserId: string;
  ownerMemberId: string;
  leaUserId: string;
  leaMemberId: string;
  mokaAgentId: string;
  mokaMemberId: string;
  noxAgentId: string;
  noxMemberId: string;
};

export type DbScene = { db: Database; ids: Ids };

function now(): Date {
  return new Date();
}

function addUser(db: Database, id: string, handleName: string): void {
  db.insert(user)
    .values({
      id,
      name: handleName,
      email: `${handleName}@test.invalid`,
      handle: handleName,
      emailVerified: true,
      createdAt: now(),
      updatedAt: now(),
    })
    .run();
}

function addAgent(
  db: Database,
  workspaceId: string,
  handleName: string,
  role: "owner" | "member" | "agent",
  userId?: string,
): { agentId?: string | undefined; memberId: string } {
  const memberId = newId();
  const agentId = role === "agent" ? newId() : undefined;
  if (agentId) {
    db.insert(handle)
      .values({ handle: handleName, userId: null, agentId })
      .run();
    db.insert(agent)
      .values({
        id: agentId,
        workspaceId,
        handle: handleName,
        filePath: `/tmp/${handleName}.md`,
      })
      .run();
  }
  db.insert(member)
    .values({
      id: memberId,
      workspaceId,
      userId: userId ?? null,
      agentId: agentId ?? null,
      role,
      joinedAt: now(),
    })
    .run();
  return { agentId, memberId };
}

export function seedWorkspace(db: Database): Ids {
  const ws = newId();
  const ownerUserId = newId();
  const leaUserId = newId();
  db.insert(workspace)
    .values({
      id: ws,
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "UTC",
      createdAt: now(),
    })
    .run();
  addUser(db, ownerUserId, "owner");
  addUser(db, leaUserId, "lea");
  const owner = addAgent(db, ws, "owner", "owner", ownerUserId);
  const lea = addAgent(db, ws, "lea", "member", leaUserId);
  const moka = addAgent(db, ws, "moka", "agent");
  const nox = addAgent(db, ws, "nox", "agent");
  return {
    ws,
    ownerUserId,
    ownerMemberId: owner.memberId,
    leaUserId,
    leaMemberId: lea.memberId,
    mokaAgentId: moka.agentId ?? "",
    mokaMemberId: moka.memberId,
    noxAgentId: nox.agentId ?? "",
    noxMemberId: nox.memberId,
  };
}

export function addLink(
  scene: DbScene,
  connectionId: string,
  memberId: string,
  externalUserId = "ext-owner",
): void {
  scene.db
    .insert(gatewayLink)
    .values({
      id: newId(),
      connectionId,
      memberId,
      externalUserId,
      externalLabel: "Owner",
      linkedAt: now(),
    })
    .run();
}

export function addRun(
  scene: DbScene,
  input: {
    id: string;
    threadId: string;
    status?: "running" | "waiting" | "done";
    startedAt?: Date;
  },
): void {
  scene.db
    .insert(run)
    .values({
      id: input.id,
      threadId: input.threadId,
      agentMemberId: scene.ids.mokaMemberId,
      status: input.status ?? "waiting",
      providerId: "",
      model: "m",
      startedAt: input.startedAt ?? now(),
    })
    .run();
}

export function addCall(
  scene: DbScene,
  input: {
    id: string;
    runId: string;
    threadId: string;
    summary?: string;
    status?: "pending" | "running" | "done";
    verdict?: "ask" | "allow" | "deny";
  },
): void {
  scene.db
    .insert(toolCall)
    .values({
      id: input.id,
      runId: input.runId,
      threadId: input.threadId,
      callId: input.id,
      toolName: "project_bash",
      inputJson: {},
      summary: input.summary ?? "git push",
      verdict: input.verdict ?? "ask",
      status: input.status ?? "pending",
      startedAt: now(),
    })
    .run();
}
