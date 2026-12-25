import type { Adopt, BirthResponse } from "@felis/shared";
import { handleSchema } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { openDm } from "../chat/dms.ts";
import { isHandleAvailable } from "../chat/handles.ts";
import { postMessage } from "../chat/post-message.ts";
import type { Database } from "../db/database.ts";
import { member, user } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { isSpaceOf } from "../spaces.ts";
import { createAgent } from "./create-agent.ts";

/** « Félix » gives `felix`, then `felix2`; a name without letters, `fallback`. */
function freeHandle(db: Database, name: string, fallback: string): string {
  const plain = name
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const stem = handleSchema.safeParse(plain).success ? plain : fallback;
  let handle = stem;
  for (let index = 2; !isHandleAvailable(db, handle); index += 1) {
    handle = `${stem}${index}`;
  }
  return handle;
}

function ownerName(db: Database, userId: string): string {
  const row = db
    .select({ name: user.name })
    .from(user)
    .where(eq(user.id, userId))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "chat:errors.memberNotFound");
  return row.name;
}

/**
 * The first agent, adopted before anything is set up: it already has a face
 * and a name, so it is no newborn, and its first words call no model.
 */
export async function adoptAgent(
  db: Database,
  dataDir: string,
  input: Adopt & { userId: string; workspaceId: string },
): Promise<BirthResponse> {
  const { userId, workspaceId, help, name } = input;
  if (!isSpaceOf(db, workspaceId, userId)) {
    throw new AppError("NOT_FOUND", "chat:errors.memberNotFound");
  }
  const locale = workspaceLocale(db, workspaceId);
  const human = ownerName(db, userId);
  const focus = translate(locale, `agents:adopt.focus.${help}`);
  const { id } = await createAgent(db, dataDir, workspaceId, {
    handle: freeHandle(db, name, translate(locale, "agents:adopt.handle")),
    name,
    description: translate(locale, `agents:adopt.description.${help}`),
    appearance: input.appearance,
    provider: input.provider,
    model: input.model,
    body: translate(locale, "agents:adopt.body", { name, human, focus }),
    ownerUserId: userId,
  });
  const { threadId } = openDm(db, userId, id);
  const author = db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.workspaceId, workspaceId), eq(member.agentId, id)))
    .get();
  if (!author) throw new AppError("NOT_FOUND", "chat:errors.memberNotFound");
  postMessage(db, {
    threadId,
    authorMemberId: author.id,
    bodyMd: translate(locale, `agents:adopt.hello.${help}`, { human }),
  });
  return { agentId: id, threadId };
}
