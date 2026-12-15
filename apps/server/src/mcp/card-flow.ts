import type { ApplyMcpCard, McpCard, Message } from "@felis/shared";
import { eq } from "drizzle-orm";
import { readCard } from "../chat/card.ts";
import { postMessage } from "../chat/post-message.ts";
import { threadWriter } from "../chat/threads.ts";
import type { Database } from "../db/database.ts";
import { message } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { assertMayChangeAgent, requireRight } from "../roles/role-guard.ts";
import type { RunService } from "../runs/service.ts";
import type { createVault } from "../vault/vault.ts";
import { activate } from "./activate.ts";
import type { McpAccess } from "./agent-access.ts";
import { serversOf } from "./apply-card.ts";
import { agentAccess, workspaceAgents } from "./grants.ts";
import { serverStatuses } from "./status.ts";
import { addServers, listServers } from "./store.ts";

export type CardDeps = {
  db: Database;
  vault: ReturnType<typeof createVault>;
  mcp?: McpAccess | undefined;
  runs: RunService;
};

/** A proposal card, read by a human who may read its thread. */
export function mcpCardAt(db: Database, userId: string, messageId: string) {
  const row = db.select().from(message).where(eq(message.id, messageId)).get();
  if (!row) throw new AppError("NOT_FOUND", "chat:errors.messageNotFound");
  const human = threadWriter(db, userId, row.threadId);
  const card = readCard(row.card);
  if (card?.kind !== "mcp") {
    throw new AppError("NOT_FOUND", "chat:errors.noProposal");
  }
  return {
    card,
    messageId: row.id,
    threadId: row.threadId,
    agentMemberId: row.authorMemberId,
    workspaceId: human.workspaceId,
    humanMemberId: human.id,
  };
}

type Found = ReturnType<typeof mcpCardAt>;

/** How each server of an accepted card stands, one line each, for the agent. */
async function statusLines(deps: CardDeps, found: Found, names: string[]) {
  const { workspaceId, agentMemberId } = found;
  const locale = workspaceLocale(deps.db, workspaceId);
  const agents = await agentAccess(deps.db, workspaceId);
  const held = agents.find((agent) => agent.memberId === agentMemberId)?.mcp;
  return serverStatuses(deps.db, deps.vault, workspaceId)
    .filter((server) => names.includes(server.name))
    .map((server) => {
      const state = translate(locale, `chat:cards.mcp.${server.state}`, {
        count: server.tools.length,
      });
      const mine = held?.some((grant) => grant.server === server.name);
      return translate(
        locale,
        mine ? "chat:cards.mcp.line" : "chat:cards.mcp.lineNotYours",
        { server: server.title, state },
      );
    });
}

/**
 * Tells the agent where its proposal stands, as a message only it reads
 * (D-060), so that it guides the human to the next step.
 */
async function report(
  deps: CardDeps,
  found: Found,
  input: { userId: string; head: "added" | "signInFailed"; names: string[] },
): Promise<Message> {
  const locale = workspaceLocale(deps.db, found.workspaceId);
  const body = [
    translate(locale, `chat:cards.mcp.${input.head}`, {
      title: found.card.title,
    }),
    ...(await statusLines(deps, found, input.names)),
  ].join("\n");
  const posted = postMessage(deps.db, {
    threadId: found.threadId,
    authorMemberId: found.humanMemberId,
    bodyMd: body,
    hidden: true,
  });
  deps.runs.signals.notify(found.workspaceId);
  deps.runs.respond(
    found.threadId,
    { messageId: posted.id, bodyMd: body, userId: input.userId },
    [found.agentMemberId],
  );
  return posted;
}

function waitsForSignIn(deps: CardDeps, found: Found, names: string[]) {
  return serverStatuses(deps.db, deps.vault, found.workspaceId).some(
    (server) => names.includes(server.name) && server.state === "connect",
  );
}

/**
 * A human accepts a proposed server: it is added with the values they typed,
 * lent to the agents they chose, and its tools are read at once. A server
 * that needs a sign-in is reported once the human is back from it.
 */
export async function acceptMcpCard(
  deps: CardDeps,
  input: ApplyMcpCard & { userId: string; messageId: string },
): Promise<McpCard> {
  const found = mcpCardAt(deps.db, input.userId, input.messageId);
  const { card, workspaceId } = found;
  requireRight(deps.db, input.userId, workspaceId, "workspace");
  const agents = new Map(
    workspaceAgents(deps.db, workspaceId).map((row) => [
      row.memberId,
      row.agentId,
    ]),
  );
  for (const memberId of input.agents) {
    const agentId = agents.get(memberId);
    if (agentId) {
      assertMayChangeAgent(deps.db, input.userId, agentId);
    }
  }
  if (card.applied) {
    throw new AppError("MCP_CARD_APPLIED", "mcp:errors.cardApplied");
  }
  const existing = listServers(deps.db, workspaceId);
  const taken = new Set(existing.map((server) => server.name));
  const { fresh, names } = serversOf(card, input.values, taken);
  addServers(deps.db, deps.vault, workspaceId, fresh);
  const applied: McpCard = { ...card, applied: names };
  // Marked before the first wait, so that a double click adds nothing twice.
  deps.db
    .update(message)
    .set({ card: applied })
    .where(eq(message.id, found.messageId))
    .run();
  const servers = listServers(deps.db, workspaceId).filter((server) =>
    names.includes(server.name),
  );
  await activate(deps, {
    userId: input.userId,
    workspaceId,
    servers,
    agents: input.agents,
  });
  if (!waitsForSignIn(deps, found, names)) {
    await report(deps, found, { userId: input.userId, head: "added", names });
  } else {
    deps.runs.signals.notify(workspaceId);
  }
  return applied;
}

/**
 * The human is back from a sign-in started on a card: the agent hears of a
 * failure at once, and of a success once no server of the card waits for one.
 * Returns the thread to go back to.
 */
export async function afterSignIn(
  deps: CardDeps,
  input: { userId: string; messageId: string; failed: boolean },
): Promise<{ workspaceId: string; threadId: string }> {
  const found = mcpCardAt(deps.db, input.userId, input.messageId);
  const names = found.card.applied ?? [];
  if (input.failed || !waitsForSignIn(deps, found, names)) {
    const head = input.failed ? "signInFailed" : "added";
    await report(deps, found, { userId: input.userId, head, names });
  }
  return { workspaceId: found.workspaceId, threadId: found.threadId };
}
