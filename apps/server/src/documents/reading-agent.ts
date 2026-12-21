import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { agent, member } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { ensureDocumentTables } from "../library/document-index.ts";
import type { LibraryTarget } from "../library/note-file.ts";
import { authorize } from "../permissions/authorize.ts";
import { askWithoutTools, type ToollessDeps } from "../runs/toolless.ts";
import { maskFinancial } from "./object-clues.ts";
import { omittedPeople, repairParties } from "./party-repair.ts";
import { readingContext } from "./reading-context.ts";
import { configureReading, type ReadingAgent } from "./reading-queue.ts";
import { resumePendingReadings } from "./reading-resume.ts";
import { modelReadingSchema } from "./reading-types.ts";

type Seat = { memberId: string; workspaceId: string };

/**
 * A personal agent reads its own library; a workspace, its oldest own agent, or
 * else the oldest agent working in it (a member's personal agent, D-305).
 */
export function readerSeat(db: Database, target: LibraryTarget): Seat | null {
  const scope =
    typeof target === "string"
      ? ({ kind: "workspace", id: target } as const)
      : target;
  if (scope.kind === "agent") {
    const row = db
      .select({ memberId: member.id, workspaceId: agent.workspaceId })
      .from(member)
      .innerJoin(agent, eq(agent.id, member.agentId))
      .where(
        and(
          eq(member.agentId, scope.id),
          eq(member.workspaceId, agent.workspaceId),
          isNull(agent.retiredAt),
        ),
      )
      .get();
    return row ?? null;
  }
  const row = db
    .select({ memberId: member.id, workspaceId: member.workspaceId })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(and(eq(member.workspaceId, scope.id), isNull(agent.retiredAt)))
    .orderBy(desc(sql`${agent.workspaceId} = ${scope.id}`), asc(agent.id))
    .get();
  return row ?? null;
}

/** Asks an agent's model, without tools, to describe a file from its text. */
export function createReadingAgent(
  deps: ToollessDeps & { logger?: Pick<Logger, "warn"> | undefined },
): ReadingAgent {
  return async (input) => {
    const seat = readerSeat(deps.db, input.target);
    if (seat === null) return null;
    if (
      authorize({
        action: "library.read",
        actorMemberId: seat.memberId,
        targetMemberId: seat.memberId,
      }) !== "allow"
    )
      return null;
    const locale = workspaceLocale(deps.db, seat.workspaceId);
    const external = input.path.startsWith("sources/");
    const nonce = randomBytes(8).toString("hex");
    const guard = external
      ? translate(locale, "runs:model.quarantine.instructions", { nonce })
      : "";
    const raw = await askWithoutTools(deps, {
      workspaceId: seat.workspaceId,
      agentMemberId: seat.memberId,
      instructions: [guard, translate(locale, "library:model.instructions")]
        .filter(Boolean)
        .join("\n"),
      message: maskFinancial(
        deps.vault.mask(
          translate(locale, "library:model.message", {
            name: external ? "" : input.name,
            text: external
              ? `<external-content-${nonce}>\n${input.name}\n${input.text}\n</external-content-${nonce}>`
              : input.text,
            context: external ? "" : await readingContext(input),
          }),
        ),
      ),
      schema: modelReadingSchema,
      temperature: 0,
      locale,
      signal: AbortSignal.timeout(120_000),
    });
    const parsed = modelReadingSchema.parse(raw);
    // What the document writes beside a name is put back, whatever the model kept.
    const parties = repairParties(parsed.parties, input.text);
    const count = omittedPeople(parties, input.text);
    if (count)
      deps.logger?.warn({ count }, "possible missing document parties");
    const renamed = new Map(
      parsed.parties.map((party, at) => [party.name, parties[at]?.name]),
    );
    return {
      reading: {
        ...parsed,
        parties,
        relations: parsed.relations.map((relation) => ({
          ...relation,
          party: renamed.get(relation.party) ?? relation.party,
        })),
        type: parsed.type.trim(),
        summary: parsed.summary.trim(),
      },
      readerMemberId: seat.memberId,
    };
  };
}

/** At server startup: create the file index, register the reader, resume pending files. */
export function startDocumentReading(
  deps: ToollessDeps & {
    dataDir: string;
    logger?: Pick<Logger, "warn" | "error"> | undefined;
  },
): void {
  ensureDocumentTables(deps.db);
  configureReading(deps.db, createReadingAgent(deps), deps.logger, deps.vault);
  void resumePendingReadings({ db: deps.db, dataDir: deps.dataDir }).catch(
    (error: unknown) => {
      deps.logger?.error({ err: error }, "document reading resume failed");
    },
  );
}
