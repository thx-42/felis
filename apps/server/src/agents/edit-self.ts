import {
  type AgentFile,
  agentTaglineSchema,
  appearanceChangeSchema,
  type Locale,
  lockedTeamOf,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { agent, member } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { readRoleBook } from "../roles/role-book.ts";
import { planningIn } from "../runs/plan.ts";
import { readAgentFile } from "./agent-store.ts";
import { recordChange } from "./chief-changes.ts";
import { seatOf } from "./seat.ts";
import { changedLook } from "./try-on.ts";

export const editSelfToolName = "edit_self";

/** Only the text zone: who the agent is and what it does (charpente). */
export function editSelfInputFor(locale: Locale) {
  return z.object({
    name: z.string().trim().min(1).max(64).optional(),
    description: agentTaglineSchema.optional(),
    body: z
      .string()
      .max(20000)
      .optional()
      .describe(translate(locale, "runs:tools.editSelfBody")),
    appearance: appearanceChangeSchema
      .optional()
      .describe(translate(locale, "runs:tools.editSelfLook")),
  });
}

type Where = {
  db: Database;
  dataDir?: string | undefined;
  workspaceId: string;
  agentMemberId: string;
  threadId?: string | undefined;
};

function selfOf(db: Database, memberId: string) {
  return db
    .select({ agentId: agent.id, filePath: agent.filePath })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.id, memberId))
    .get();
}

/**
 * The agent rewrites its own name, description or instructions. Its power
 * zone stays as a human set it. The change is journaled like a chief's: a
 * human can undo it from the org chart.
 */
export async function editSelfTool(where: Where, raw: unknown) {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const say = (key: Parameters<typeof translate>[1], failed = false) => ({
    text: translate(locale, key),
    failed,
  });
  const parsed = editSelfInputFor(locale).safeParse(raw);
  if (!parsed.success) return say("runs:model.self.malformed", true);
  const input = parsed.data;
  if (Object.values(input).every((value) => value === undefined)) {
    return say("runs:model.self.nothing", true);
  }
  const self = selfOf(where.db, where.agentMemberId);
  const verdict = authorize({
    actorMemberId: where.agentMemberId,
    targetMemberId: where.agentMemberId,
    action: "self.edit",
    planning: planningIn(where.db, where.threadId),
  });
  // What a visitor read here must not reshape who it is everywhere.
  const away = seatOf(where.db, where.agentMemberId)?.away ?? false;
  const locked =
    lockedTeamOf(
      readRoleBook(where.db, where.workspaceId),
      where.agentMemberId,
    ) !== undefined;
  if (!self || locked || verdict !== "allow" || !where.dataDir || away) {
    return say("runs:model.refusedByRule", true);
  }
  const before = await readAgentFile(self.filePath);
  const after: AgentFile = {
    header: {
      ...before.header,
      ...(input.name !== undefined && { name: input.name }),
      ...(input.description !== undefined && {
        description: input.description,
      }),
      ...(input.appearance && {
        appearance: changedLook(before.header.appearance, input.appearance),
      }),
    },
    body: input.body ?? before.body,
  };
  await recordChange(
    { db: where.db, dataDir: where.dataDir, workspaceId: where.workspaceId },
    {
      chiefMemberId: where.agentMemberId,
      kind: "update",
      agentId: self.agentId,
      before,
      after,
      waits: false,
    },
  );
  return say("runs:model.self.done");
}
