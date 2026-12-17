import { rm } from "node:fs/promises";
import type {
  AgentFile,
  ApplyProfile,
  Locale,
  ProfileCard,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { readCard } from "../chat/card.ts";
import { isRoom } from "../chat/room-kind.ts";
import type { Database } from "../db/database.ts";
import {
  agent,
  channel,
  handle,
  member,
  message,
  run,
  thread,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { agentFilePath, readAgentFile, writeAgentFile } from "./agent-store.ts";
import { loadAgentToChange } from "./create-agent.ts";
import { withReservedHandle } from "./reserve-handle.ts";

type Input = ApplyProfile & { userId: string; agentId: string };
type Row = ReturnType<typeof loadAgentToChange>;

function memberIdOf(db: Database, agentId: string): string {
  const row = db
    .select({ id: member.id })
    .from(member)
    .innerJoin(
      agent,
      and(
        eq(agent.id, member.agentId),
        eq(agent.workspaceId, member.workspaceId),
      ),
    )
    .where(eq(member.agentId, agentId))
    .get();
  if (!row) {
    throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  }
  return row.id;
}

/** The proposal a message carries, only if this agent wrote it. */
function proposalOf(
  db: Database,
  agentId: string,
  messageId: string,
): ProfileCard {
  const row = db
    .select({ card: message.card })
    .from(message)
    .where(
      and(
        eq(message.id, messageId),
        eq(message.authorMemberId, memberIdOf(db, agentId)),
      ),
    )
    .get();
  const card = row ? readCard(row.card) : null;
  if (card?.kind !== "profile" || card.applied) {
    throw new AppError("NOT_FOUND", "agents:errors.profileProposalGone");
  }
  return card;
}

function newFile(
  current: AgentFile,
  input: Input,
  proposal: ProfileCard | undefined,
  locale: Locale,
): AgentFile {
  const { nascent, ...header } = current.header;
  const description =
    proposal?.description ||
    (nascent
      ? translate(locale, "agents:defaults.description")
      : header.description);
  const body =
    proposal?.instructions ||
    (nascent
      ? translate(locale, "agents:defaults.body", {
          name: input.name,
        })
      : current.body);
  const title = proposal?.title || header.title;
  return {
    header: {
      ...header,
      ...(title ? { title } : {}),
      handle: input.handle,
      name: input.name,
      appearance: input.appearance,
      description,
    },
    body,
  };
}

/** Rooms led by the agent where nothing has happened yet. */
function silentThreads(db: Database, agentId: string): string[] {
  return db
    .select({ id: thread.id })
    .from(thread)
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .where(
      and(
        isRoom(),
        eq(channel.principalAgentMemberId, memberIdOf(db, agentId)),
      ),
    )
    .all()
    .map((row) => row.id)
    .filter(
      (id) =>
        !db.select().from(message).where(eq(message.threadId, id)).get() &&
        !db.select().from(run).where(eq(run.threadId, id)).get(),
    );
}

function record(
  db: Database,
  row: Row,
  input: Input,
  filePath: string,
  proposal: ProfileCard | undefined,
): void {
  db.transaction((tx) => {
    if (input.handle !== row.handle) {
      tx.insert(handle).values({ handle: input.handle, agentId: row.id }).run();
      tx.update(agent)
        .set({ handle: input.handle, filePath })
        .where(eq(agent.id, row.id))
        .run();
      tx.delete(handle).where(eq(handle.handle, row.handle)).run();
    }
    if (proposal && input.messageId) {
      const { appearance, name, handle: chosen } = input;
      tx.update(message)
        .set({
          card: {
            ...proposal,
            appearance,
            name,
            handle: chosen,
            applied: true,
          },
        })
        .where(eq(message.id, input.messageId))
        .run();
    }
  });
}

/** Renaming moves the file: the new one is removed if the database refuses. */
async function write(
  db: Database,
  dataDir: string,
  row: Row,
  input: Input,
): Promise<{ wasNascent: boolean }> {
  const proposal = input.messageId
    ? proposalOf(db, row.id, input.messageId)
    : undefined;
  const current = await readAgentFile(row.filePath);
  const renamed = input.handle !== row.handle;
  const filePath = renamed
    ? agentFilePath(dataDir, row.workspaceId, input.handle)
    : row.filePath;
  await writeAgentFile(
    filePath,
    newFile(current, input, proposal, workspaceLocale(db, row.workspaceId)),
  );
  try {
    record(db, row, input, filePath, proposal);
  } catch (error) {
    if (renamed) await rm(filePath, { force: true });
    else await writeAgentFile(filePath, current);
    throw error;
  }
  if (renamed) await rm(row.filePath, { force: true });
  return { wasNascent: current.header.nascent === true };
}

/**
 * A human accepts an identity for an agent. This is the only way a handle
 * changes, and no agent can call it.
 */
export function applyProfile(
  db: Database,
  dataDir: string,
  input: Input,
): Promise<{ threadsToGreet: string[]; wasNascent: boolean }> {
  // One change per agent at a time: the next reads the proposal, the file
  // and the row the previous one left, and finds the proposal used.
  const before = changing.get(input.agentId) ?? Promise.resolve();
  const done = before.then(() => change(db, dataDir, input));
  const settled = done.catch(() => undefined);
  changing.set(input.agentId, settled);
  void settled.then(() => {
    if (changing.get(input.agentId) === settled) {
      changing.delete(input.agentId);
    }
  });
  return done;
}

const changing = new Map<string, Promise<unknown>>();

async function change(
  db: Database,
  dataDir: string,
  input: Input,
): Promise<{ threadsToGreet: string[]; wasNascent: boolean }> {
  const row = loadAgentToChange(db, input.userId, input.agentId);
  const apply = () => write(db, dataDir, row, input);
  const { wasNascent } =
    input.handle === row.handle
      ? await apply()
      : await withReservedHandle(db, input.handle, apply);
  return {
    threadsToGreet: wasNascent ? silentThreads(db, row.id) : [],
    wasNascent,
  };
}
