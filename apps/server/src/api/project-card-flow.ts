import type {
  CreateProject,
  Locale,
  Project,
  ProjectCard,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { readCard } from "../chat/card.ts";
import { postMessage } from "../chat/post-message.ts";
import { threadWriter } from "../chat/threads.ts";
import { message } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { agentOf } from "../projects/agent-rights.ts";
import { setProjectLead } from "../projects/project-lead.ts";
import { createProject } from "../projects/project-store.ts";
import type { RunService } from "../runs/service.ts";
import { type PowerDeps, startForPerson } from "./project-start.ts";

export type ProjectCardDeps = PowerDeps & { runs: RunService };

const gibibyte = 1024 ** 3;
const mebibyte = 1024 ** 2;

/** A project proposal, read by a human of its thread in this workspace. */
function projectCardAt(
  deps: ProjectCardDeps,
  input: { userId: string; workspaceId: string; messageId: string },
) {
  const row = deps.db
    .select()
    .from(message)
    .where(eq(message.id, input.messageId))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "chat:errors.messageNotFound");
  const human = threadWriter(deps.db, input.userId, row.threadId);
  const card = readCard(row.card);
  if (card?.kind !== "project" || human.workspaceId !== input.workspaceId) {
    throw new AppError("NOT_FOUND", "chat:errors.noProposal");
  }
  return {
    card,
    messageId: row.id,
    threadId: row.threadId,
    agentMemberId: row.authorMemberId,
    humanMemberId: human.id,
  };
}

type Found = ReturnType<typeof projectCardAt>;

function memoryText(locale: Locale, bytes: number): string {
  return bytes < gibibyte
    ? translate(locale, "chat:cards.project.memoryMb", {
        size: Math.round(bytes / mebibyte),
      })
    : translate(locale, "chat:cards.project.memoryGb", {
        size: new Intl.NumberFormat(locale).format(bytes / gibibyte),
      });
}

/** Tells the agent its project is ready, or why it did not start (D-060). */
function report(
  deps: ProjectCardDeps,
  found: Found,
  input: { userId: string; project: Project; error?: unknown },
): void {
  const { project, error } = input;
  const locale = workspaceLocale(deps.db, project.workspaceId);
  const body =
    error === undefined
      ? translate(locale, "chat:cards.project.created", {
          name: project.name,
          cpus: new Intl.NumberFormat(locale).format(project.cpus),
          memory: memoryText(locale, project.memoryBytes),
        })
      : translate(locale, "chat:cards.project.startFailed", {
          name: project.name,
          error:
            error instanceof AppError
              ? error.messageIn(locale)
              : translate(locale, "common:errors.internal"),
        });
  const posted = postMessage(deps.db, {
    threadId: found.threadId,
    authorMemberId: found.humanMemberId,
    bodyMd: body,
    hidden: true,
  });
  deps.runs.signals.notify(project.workspaceId);
  deps.runs.respond(
    found.threadId,
    { messageId: posted.id, bodyMd: body, userId: input.userId },
    [found.agentMemberId],
  );
}

/**
 * A human accepts a proposed project, as they changed it: it is created, the
 * proposing agent may change it, and it starts. If it cannot start, it stays
 * created, the agent hears why, and so does the human.
 */
export async function acceptProjectCard(
  deps: ProjectCardDeps,
  input: {
    userId: string;
    workspaceId: string;
    messageId: string;
    body: CreateProject;
  },
): Promise<{ card: ProjectCard; project: Project }> {
  const found = projectCardAt(deps, input);
  if (found.card.applied) {
    throw new AppError("PROJECT_CARD_APPLIED", "projects:errors.cardApplied");
  }
  const { db } = deps;
  const { workspaceId, userId } = input;
  const created = createProject(db, workspaceId, input.body);
  if (agentOf(db, found.agentMemberId) !== null) {
    // The proposing agent leads the project, and may change it (D-168).
    setProjectLead(db, {
      userId,
      workspaceId,
      projectId: created.id,
      lead: { kind: "agent", memberId: found.agentMemberId },
    });
  }
  const card: ProjectCard = {
    ...found.card,
    applied: { projectId: created.id },
  };
  // Marked before the first wait, so that a double click creates nothing twice.
  db.update(message).set({ card }).where(eq(message.id, found.messageId)).run();
  try {
    const project = await startForPerson(deps, {
      workspaceId,
      userId,
      projectId: created.id,
    });
    report(deps, found, { userId, project });
    return { card, project };
  } catch (error) {
    report(deps, found, { userId, project: created, error });
    throw error;
  }
}
