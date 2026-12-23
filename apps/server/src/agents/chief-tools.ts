import {
  type AgentFile,
  agentTaglineSchema,
  handleSchema,
  type Locale,
} from "@felis/shared";
import { and, eq, or } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { agent, handle, member } from "../db/schema.ts";
import { perLocale, type TextKey, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { standingOf } from "../roles/agent-powers.ts";
import { planningIn } from "../runs/plan.ts";
import { readAgentFile } from "./agent-store.ts";
import { recordChange, reportAppearance } from "./chief-changes.ts";
import { needsOwnerApproval } from "./personal-guard.ts";

export const chiefToolNames = ["create_agent", "update_agent", "retire_agent"];

const body = z.string().max(20000);
const name = z.string().trim().min(1).max(64);

export function createAgentInputFor(locale: Locale) {
  return z.object({
    handle: handleSchema.describe(translate(locale, "runs:tools.chiefHandle")),
    name,
    description: agentTaglineSchema,
    body: body.describe(translate(locale, "runs:tools.chiefBody")),
  });
}

export function updateAgentInputFor(locale: Locale) {
  return z.object({
    handle: handleSchema.describe(translate(locale, "runs:tools.chiefHandle")),
    name: name.optional(),
    description: agentTaglineSchema.optional(),
    body: body.optional().describe(translate(locale, "runs:tools.chiefBody")),
  });
}

export function retireAgentInputFor(locale: Locale) {
  return z.object({
    handle: handleSchema.describe(translate(locale, "runs:tools.chiefHandle")),
  });
}

/** The tools on other agents, offered only when a role allows one (D-244). */
const chiefToolsByLocale = perLocale((locale: Locale) => ({
  create_agent: {
    description: translate(locale, "runs:tools.createAgent"),
    inputSchema: createAgentInputFor(locale),
  },
  update_agent: {
    description: translate(locale, "runs:tools.updateAgent"),
    inputSchema: updateAgentInputFor(locale),
  },
  retire_agent: {
    description: translate(locale, "runs:tools.retireAgent"),
    inputSchema: retireAgentInputFor(locale),
  },
}));

export function chiefSpecs(locale: Locale) {
  return chiefToolsByLocale[locale];
}

type Where = {
  db: Database;
  workspaceId: string;
  agentMemberId: string;
  threadId?: string | undefined;
  dataDir?: string | undefined;
};
type Answer = { text: string; failed: boolean };

/** The member a handle names in the workspace, agent or human, with its file. */
async function named(db: Database, workspaceId: string, value: string) {
  const row = db
    .select({
      id: member.id,
      filePath: agent.filePath,
      agentId: agent.id,
      retiredAt: agent.retiredAt,
    })
    .from(handle)
    .innerJoin(
      member,
      or(eq(member.agentId, handle.agentId), eq(member.userId, handle.userId)),
    )
    .leftJoin(agent, eq(agent.id, member.agentId))
    .where(and(eq(handle.handle, value), eq(member.workspaceId, workspaceId)))
    .get();
  if (!row) return undefined;
  // Its real file, even for a visitor: a change must not cost it its powers.
  const file = row.filePath ? await readAgentFile(row.filePath) : undefined;
  return { ...row, file };
}

const say = (locale: Locale, key: TextKey, params = {}, failed = false) => ({
  text: translate(locale, key, params),
  failed,
});

async function chiefOf(where: Where) {
  const self = where.db
    .select({ filePath: agent.filePath })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.id, where.agentMemberId))
    .get();
  return self ? readAgentFile(self.filePath) : undefined;
}

type Kind = "create" | "update" | "retire";

/** authorize(), then the change recorded: applied, or waiting for a human. */
async function act(
  where: Where,
  input: { kind: Kind; target?: string; handle: string },
  change: { agentId?: string; before?: AgentFile; after?: AgentFile },
): Promise<Answer> {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const { target, kind } = input;
  const verdict = authorize({
    actorMemberId: where.agentMemberId,
    targetMemberId: target ?? where.agentMemberId,
    action: `agent.${kind}`,
    standing: standingOf(where.db, where.workspaceId, {
      actor: where.agentMemberId,
      target,
      kind: kind === "retire" ? "delete" : kind,
    }),
    planning: planningIn(where.db, where.threadId),
  });
  if (verdict === "deny" || !where.dataDir) {
    return say(
      locale,
      "runs:model.chief.refused",
      { handle: input.handle },
      true,
    );
  }
  // A personal agent is only touched with its owner's yes, whatever the chief's
  // own settings say.
  const waits =
    verdict === "ask" ||
    (change.agentId !== undefined &&
      needsOwnerApproval(where.db, {
        actorMemberId: where.agentMemberId,
        targetAgentId: change.agentId,
      }));
  await recordChange(
    { db: where.db, dataDir: where.dataDir, workspaceId: where.workspaceId },
    {
      chiefMemberId: where.agentMemberId,
      kind: input.kind,
      ...change,
      waits,
    },
  );
  const key = waits ? "runs:model.chief.waits" : "runs:model.chief.done";
  return say(locale, key, { handle: input.handle });
}

export async function createAgentTool(where: Where, raw: unknown) {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const input = createAgentInputFor(locale).parse(raw);
  const chief = await chiefOf(where);
  if (await named(where.db, where.workspaceId, input.handle)) {
    return say(
      locale,
      "runs:model.chief.taken",
      { handle: input.handle },
      true,
    );
  }
  const after: AgentFile = {
    header: {
      handle: input.handle,
      provider: chief?.header.provider ?? "",
      model: chief?.header.model ?? "",
      name: input.name,
      description: input.description,
      appearance: reportAppearance(input.handle),
    },
    body: input.body,
  };
  return act(where, { kind: "create", handle: input.handle }, { after });
}

/** The agent a handle names; none if not one, or gone. */
async function report(where: Where, value: string) {
  const found = await named(where.db, where.workspaceId, value);
  if (!found?.file || !found.agentId || found.retiredAt) return undefined;
  return { ...found, file: found.file, agentId: found.agentId };
}

export async function updateAgentTool(where: Where, raw: unknown) {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const input = updateAgentInputFor(locale).parse(raw);
  const found = await report(where, input.handle);
  if (!found)
    return say(
      locale,
      "runs:model.chief.unknown",
      { handle: input.handle },
      true,
    );
  // Only who it is and what it does: never a field of its power zone.
  const after: AgentFile = {
    header: {
      ...found.file.header,
      ...(input.name && { name: input.name }),
      ...(input.description !== undefined && {
        description: input.description,
      }),
    },
    body: input.body ?? found.file.body,
  };
  return act(
    where,
    {
      kind: "update",
      target: found.id,
      handle: input.handle,
    },
    { agentId: found.agentId, before: found.file, after },
  );
}

export async function retireAgentTool(where: Where, raw: unknown) {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const input = retireAgentInputFor(locale).parse(raw);
  const found = await report(where, input.handle);
  if (!found)
    return say(
      locale,
      "runs:model.chief.unknown",
      { handle: input.handle },
      true,
    );
  return act(
    where,
    {
      kind: "retire",
      target: found.id,
      handle: input.handle,
    },
    { agentId: found.agentId, before: found.file },
  );
}
