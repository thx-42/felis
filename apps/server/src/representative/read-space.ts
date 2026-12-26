import type { Locale } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Logger } from "pino";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import {
  member,
  representativeItem,
  representativePlace,
  user,
} from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { memberHandles } from "../runs/member-handles.ts";
import { askWithoutTools, type ToollessDeps } from "../runs/toolless.ts";
import { type AlertDeps, alertOwner } from "./alert.ts";
import { openQuestion, spokeEnough } from "./question.ts";
import { mayReply, type ReplyDeps, replyVerdict, sendReply } from "./reply.ts";
import type { ItemRow } from "./report.ts";
import { type FollowedPlace, followedPlaces } from "./store.ts";
import {
  answeredElsewhere,
  idAt,
  openTo,
  type Said,
  saidSince,
  transcript,
} from "./talk.ts";

export type RepresentDeps = ToollessDeps &
  ReplyDeps &
  AlertDeps & { logger?: Pick<Logger, "warn"> | undefined };

const firstLook = 24 * 60 * 60_000;
/** What a reply may draw on, back in time. */
const contextMs = 3 * 24 * 60 * 60_000;
const timeoutMs = 90_000;

const short = (max: number) =>
  z.string().overwrite((text) => text.trim().slice(0, max));

const readingSchema = z.object({
  items: z.array(
    z.object({
      message: z.number().int(),
      text: short(280),
      waits: z.boolean(),
      urgent: z.boolean(),
    }),
  ),
});
const replySchema = z.object({ reply: short(4_000), sure: z.boolean() });

const itemsPerReading = 6;

function ownerName(db: Database, userId: string): string {
  return (
    db.select({ name: user.name }).from(user).where(eq(user.id, userId)).get()
      ?.name ?? ""
  );
}

async function ask<T>(
  deps: RepresentDeps,
  place: FollowedPlace,
  input: { key: "report" | "reply"; said: Said[]; schema: z.ZodType<T> } & {
    params?: Record<string, string>;
    /** The number of a message, once each has one. */
    about?: ((shown: Said[]) => string) | undefined;
  },
): Promise<{ answer: T; shown: Said[] }> {
  const locale: Locale = workspaceLocale(deps.db, place.workspaceId);
  const { nonce, text, shown } = transcript(
    deps.db,
    place.workspaceId,
    input.said,
  );
  const handles = memberHandles(deps.db, place.workspaceId);
  const answer = input.schema.parse(
    await askWithoutTools(deps, {
      workspaceId: place.workspaceId,
      agentMemberId: place.agentMemberId,
      userId: place.userId,
      instructions: [
        translate(locale, "representative:model.outside", { nonce }),
        translate(locale, `representative:model.${input.key}`, {
          owner: ownerName(deps.db, place.userId),
          handle: handles.get(place.ownerMemberId)?.handle ?? "",
          max: itemsPerReading,
          number: input.about?.(shown) ?? "",
        }),
      ].join("\n\n"),
      message: deps.vault.mask(text),
      schema: input.schema,
      small: input.key === "report",
      locale,
      signal: () => AbortSignal.timeout(timeoutMs),
    }),
  );
  return { answer, shown };
}

/**
 * Writes the reply someone waits for. The model has no tool and reads only what
 * everyone in that conversation could read: nothing else can come out.
 */
async function prepareReply(
  deps: RepresentDeps,
  place: FollowedPlace,
  row: ItemRow,
  asked: Said,
): Promise<void> {
  const { db } = deps;
  if (replyVerdict(place, place.agentMemberId) === "deny") return;
  const here = { threadId: asked.threadId, messageId: asked.id };
  if (answeredElsewhere(db, asked) || !mayReply(db, place, here)) return;
  const byAgent = openQuestion(db, place, asked.threadId) === asked.id;
  if (byAgent && !place.answersAgents) return;
  const around = saidSince(db, {
    workspaceId: place.workspaceId,
    reader: place.ownerMemberId,
    after: idAt(new Date(Date.now() - contextMs)),
  });
  const { answer } = await ask(deps, place, {
    key: "reply",
    said: openTo(around, asked.threadId),
    schema: replySchema,
    about: (shown) => String(shown.findIndex((one) => one.id === asked.id) + 1),
  });
  if (answer.reply === "") return;
  db.update(representativeItem)
    .set({ reply: answer.reply })
    .where(eq(representativeItem.id, row.id))
    .run();
  // The settings and the conversation may have changed while the model wrote.
  const now = followedPlaces(db).find(
    (one) =>
      one.userId === place.userId &&
      one.workspaceId === place.workspaceId &&
      one.agentMemberId === place.agentMemberId,
  );
  // Only to a person: two representatives would answer each other for ever.
  // An agent at work for its owner is told a few times, then they take over.
  if (byAgent ? !now?.answersAgents : !askedByHuman(db, asked)) return;
  if (!now || !answer.sure || !mayReply(db, now, here)) return;
  if (byAgent && spokeEnough(db, now, asked.threadId)) return;
  if (replyVerdict(now, now.agentMemberId) !== "allow") return;
  if (ownerWroteAfter(db, now, asked)) return;
  sendReply(deps, now, row, { text: answer.reply, status: "alone" });
}

function askedByHuman(db: Database, asked: Said): boolean {
  const author = db
    .select({ agentId: member.agentId })
    .from(member)
    .where(eq(member.id, asked.authorMemberId))
    .get();
  return author !== undefined && author.agentId === null;
}

function ownerWroteAfter(
  db: Database,
  place: FollowedPlace,
  asked: Said,
): boolean {
  return saidSince(db, {
    workspaceId: place.workspaceId,
    reader: place.ownerMemberId,
    after: asked.id,
  }).some(
    (one) =>
      one.threadId === asked.threadId &&
      one.authorMemberId === place.ownerMemberId,
  );
}

const placeRow = (place: FollowedPlace) =>
  and(
    eq(representativePlace.userId, place.userId),
    eq(representativePlace.workspaceId, place.workspaceId),
  );

/** One line per thing told, once each. */
function keepItem(
  db: Database,
  place: FollowedPlace,
  asked: Said,
  item: { text: string; waits: boolean },
): ItemRow | undefined {
  return db
    .insert(representativeItem)
    .values({
      id: newId(),
      userId: place.userId,
      workspaceId: place.workspaceId,
      threadId: asked.threadId,
      messageId: asked.id,
      text: item.text,
      status: item.waits ? "asks" : "news",
      createdAt: new Date(),
    })
    .onConflictDoNothing()
    .returning()
    .get();
}

/** The human's own talk with the agent is no news to them. */
function newsFor(place: FollowedPlace, said: Said[]): Said[] {
  return said.filter(
    ({ place: { channel } }) =>
      channel.kind !== "dm" ||
      channel.principalAgentMemberId !== place.agentMemberId,
  );
}

export function unreadBy(db: Database, place: FollowedPlace, now: Date) {
  const after = place.readThrough ?? idAt(new Date(now.getTime() - firstLook));
  return newsFor(
    place,
    saidSince(db, {
      workspaceId: place.workspaceId,
      reader: place.ownerMemberId,
      after,
    }),
  );
}

/** Reads what is new in one workspace, reports it, and prepares the replies. */
export async function readSpace(
  deps: RepresentDeps,
  place: FollowedPlace,
  fresh: Said[],
  now: Date,
): Promise<void> {
  const { db } = deps;
  const { answer, shown } = await ask(deps, place, {
    key: "report",
    said: fresh,
    schema: readingSchema,
  });
  const waiting: { row: ItemRow; asked: Said; urgent: boolean }[] = [];
  for (const item of answer.items.slice(0, itemsPerReading)) {
    const asked = shown[item.message - 1];
    if (!asked || item.text === "") continue;
    // Nobody waits for an answer to what the human wrote themselves.
    const waits =
      (item.waits || openQuestion(db, place, asked.threadId) === asked.id) &&
      asked.authorMemberId !== place.ownerMemberId &&
      !ownerWroteAfter(db, place, asked);
    const row = keepItem(db, place, asked, { text: item.text, waits });
    if (row && waits) waiting.push({ row, asked, urgent: item.urgent });
  }
  db.update(representativePlace)
    .set({ readThrough: fresh.at(-1)?.id ?? place.readThrough, readAt: now })
    .where(placeRow(place))
    .run();
  deps.notify(place.workspaceId);
  for (const { row, asked } of waiting) {
    try {
      await prepareReply(deps, place, row, asked);
    } catch (err) {
      // The report already says who waits: they answer themselves.
      deps.logger?.warn({ err, itemId: row.id }, "preparing a reply failed");
    }
  }
  // One notice per reading, once it is known what it could not settle alone.
  for (const { row, urgent } of waiting) {
    if (urgent && alertOwner(deps, place, row.id)) return;
  }
}
