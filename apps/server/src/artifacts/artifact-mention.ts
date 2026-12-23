import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { agentReaches, reachOf, readsAsMember } from "./access.ts";
import { getArtifact, readFiles } from "./artifact-store.ts";

/** Beyond this, an artifact's files are cut before the agent reads them. */
const textMax = 100_000;

/**
 * A human names only artifacts of the workspace they may read: naming one
 * gives its content to the agents of the conversation.
 */
export function checkArtifacts(
  db: Database,
  author: { userId: string; workspaceId: string },
  ids: string[],
): void {
  for (const id of new Set(ids)) {
    const found = getArtifact(db, id);
    const named =
      found !== undefined &&
      found.workspaceId === author.workspaceId &&
      readsAsMember(reachOf(db, found, author.userId));
    if (!named) {
      throw new AppError(
        "MENTION_INVALID",
        "chat:errors.artifactMentionInvalid",
      );
    }
  }
}

/** The files of the artifact's current version, cut once too long. */
function filesOf(db: Database, id: string, version: number): string {
  let left = textMax;
  const parts: string[] = [];
  for (const file of readFiles(db, id, version)) {
    if (left <= 0) break;
    const text = file.content.slice(0, left);
    left -= text.length;
    parts.push(`${file.path} :\n\`\`\`\n${text}\n\`\`\``);
  }
  return parts.join("\n\n");
}

/**
 * What the # artifacts of a message give the agent to read (by id): those it
 * reaches from this conversation, for everyone in it reads its answer (D-230).
 */
export function artifactsText(
  where: {
    db: Database;
    workspaceId: string;
    threadId: string;
    runId?: string;
  },
  ids: string[],
): string[] {
  const locale = workspaceLocale(where.db, where.workspaceId);
  return ids.map((id) => {
    const found = getArtifact(where.db, id);
    if (found === undefined || !agentReaches(where.db, found, where)) {
      return translate(locale, "runs:model.artifactMissing");
    }
    const head = translate(locale, "runs:model.artifactHeader", {
      title: found.title,
      kind: found.kind,
      slug: found.slug,
      version: found.version,
    });
    return `${head}\n\n${filesOf(where.db, id, found.version)}`;
  });
}
