import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { agent, member } from "../db/schema.ts";
import { workspaceToday } from "../db/workspace-timezone.ts";
import { prepareDraft } from "../follow-ups/draft.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { ensureDocumentTables } from "../library/document-index.ts";
import { storedDocumentOf } from "../library/document-note.ts";
import {
  type LibraryTarget,
  libraryKey,
  readNoteContent,
} from "../library/note-file.ts";
import { authorize } from "../permissions/authorize.ts";
import {
  askWithoutTools,
  type ToollessAsk,
  type ToollessDeps,
} from "../runs/toolless.ts";
import { maskFinancial } from "./object-clues.ts";
import { ownDate } from "./own-date.ts";
import { omittedPeople, repairParties } from "./party-repair.ts";
import { askAgainIfCut, whenProviderAnswers } from "./provider-pause.ts";
import { readingContext } from "./reading-context.ts";
import { configureReading, type ReadingAgent } from "./reading-queue.ts";
import { resumePendingReadings } from "./reading-resume.ts";
import { salvageReading } from "./reading-salvage.ts";
import { modelReadingSchema } from "./reading-types.ts";
import { namedRelations } from "./relations-party.ts";

type Seat = { memberId: string; workspaceId: string };

/**
 * A personal agent reads its own library; a workspace, its oldest own agent, a
 * personal one only when it has no other, or else the oldest agent working in
 * it (D-305).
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
    .orderBy(
      desc(sql`${agent.workspaceId} = ${scope.id}`),
      sql`${agent.ownerUserId} IS NOT NULL`,
      asc(agent.id),
    )
    .get();
  return row ?? null;
}

/**
 * A file that came by mail or by a messaging app was written by anyone: its
 * text is data, wherever it is kept.
 */
async function sentIn(input: Parameters<ReadingAgent>[0]): Promise<boolean> {
  const { source } = storedDocumentOf(
    input.path,
    await readNoteContent(input.dataDir, input.target, input.path),
  );
  return source === "email" || source === "messaging";
}

/** What the model is asked about one file, or one slice of a long one. */
async function questionAbout(
  deps: ToollessDeps,
  input: Parameters<ReadingAgent>[0],
  seat: Seat,
) {
  const locale = workspaceLocale(deps.db, seat.workspaceId);
  const external = input.path.startsWith("sources/");
  const outside = external || (await sentIn(input));
  const known = external ? null : await readingContext(input);
  const nonce = randomBytes(8).toString("hex");
  const guard = outside
    ? translate(locale, "runs:model.quarantine.instructions", { nonce })
    : "";
  const question = {
    workspaceId: seat.workspaceId,
    agentMemberId: seat.memberId,
    instructions: [guard, translate(locale, "library:model.instructions")]
      .filter(Boolean)
      .join("\n"),
    message: maskFinancial(
      deps.vault.mask(
        translate(locale, "library:model.message", {
          name: outside ? "" : input.name,
          text: outside
            ? `<external-content-${nonce}>\n${input.name}\n${input.text}\n</external-content-${nonce}>`
            : input.text,
          context: known?.text ?? "",
          today: workspaceToday(deps.db, seat.workspaceId),
        }),
      ),
    ),
    schema: modelReadingSchema,
    temperature: 0,
    lenient: true,
    quick: true,
    locale,
  };
  const none = new Map<string, string>();
  return { question, ids: known?.ids ?? none, names: known?.names ?? none };
}

/** One answer, waiting out a provider that refuses for now (D-363). */
function ask(
  deps: ReaderDeps,
  library: string,
  question: Omit<ToollessAsk, "signal">,
): Promise<unknown> {
  return whenProviderAnswers(
    library,
    () =>
      askAgainIfCut(() =>
        askWithoutTools(deps, {
          ...question,
          signal: () => AbortSignal.timeout(120_000),
        }),
      ),
    (error, ms) =>
      deps.logger?.warn(
        { status: error.statusCode, ms },
        "model provider unavailable; reading waits",
      ),
  );
}

type ReaderDeps = ToollessDeps & { logger?: Pick<Logger, "warn"> | undefined };

/** Asks an agent's model, without tools, to describe a file from its text. */
export function createReadingAgent(deps: ReaderDeps): ReadingAgent {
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
    const { question, ids, names } = await questionAbout(deps, input, seat);
    const raw = await ask(deps, libraryKey(input.target), question);
    const parsed = modelReadingSchema.parse(salvageReading(raw));
    // What the document writes beside a name is put back, whatever the model kept.
    const parties = repairParties(parsed.parties, input.text);
    const count = omittedPeople(parties, input.text);
    if (count)
      deps.logger?.warn({ count }, "possible missing document parties");
    return {
      reading: {
        ...parsed,
        date: ownDate(parsed.date, parsed.data),
        parties,
        relations: namedRelations(parsed.relations, parties, ids, names),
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
  configureReading(
    deps.db,
    createReadingAgent(deps),
    deps.logger,
    deps.vault,
    (target, path) => prepareDraft(deps, target, path),
  );
  void resumePendingReadings({ db: deps.db, dataDir: deps.dataDir }).catch(
    (error: unknown) => {
      deps.logger?.error({ err: error }, "document reading resume failed");
    },
  );
}
