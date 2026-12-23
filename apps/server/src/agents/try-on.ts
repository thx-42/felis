import {
  type AgentAppearance,
  agentAppearanceSchema,
  appearanceChangeSchema,
  type Card,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agent, member } from "../db/schema.ts";
import { authorize } from "../permissions/authorize.ts";
import { changeAgentFile } from "./change-agent-file.ts";

/** Only the traits named change; the rest of the cat stays. */
export function changedLook(
  current: AgentAppearance,
  change: unknown,
): AgentAppearance {
  const named = Object.entries(appearanceChangeSchema.parse(change ?? {}));
  return agentAppearanceSchema.parse({
    ...current,
    ...Object.fromEntries(named.filter(([, value]) => value !== undefined)),
  });
}

/**
 * A newborn shows the look it asks about: its file wears it at once, so the
 * conversation and the preview never disagree. Born agents change their look
 * with `edit_self`.
 */
export async function tryOn(
  db: Database,
  agentMemberId: string,
  card: Card | undefined,
): Promise<void> {
  if (card?.kind !== "choices" || !card.appearance) return;
  const row = db
    .select({ filePath: agent.filePath })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.id, agentMemberId))
    .get();
  const verdict = authorize({
    actorMemberId: agentMemberId,
    targetMemberId: agentMemberId,
    action: "self.edit",
  });
  if (!row || verdict !== "allow") return;
  const { appearance: change } = card;
  await changeAgentFile(row.filePath, (file) => {
    if (!file.header.nascent) return file;
    const appearance = changedLook(file.header.appearance, change);
    return { ...file, header: { ...file.header, appearance } };
  });
}
