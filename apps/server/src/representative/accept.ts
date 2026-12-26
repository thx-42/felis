import type { ToolDecision } from "@felis/shared";
import { and, eq, isNull, lte, ne } from "drizzle-orm";
import type { Logger } from "pino";
import { z } from "zod";
import { postMessage } from "../chat/post-message.ts";
import { newId } from "../db/id.ts";
import {
  channel,
  representativeItem,
  run,
  thread,
  toolCall,
  user,
} from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { memberHandles } from "../runs/member-handles.ts";
import { askWithoutTools, type ToollessDeps } from "../runs/toolless.ts";
import type { ReplyDeps } from "./reply.ts";
import { type FollowedPlace, followedPlaces } from "./store.ts";
import { idAt, saidSince, transcript } from "./talk.ts";

export type AcceptDeps = ToollessDeps &
  ReplyDeps & {
    logger?: Pick<Logger, "warn"> | undefined;
    /** Decides a call as its owner would by a click. */
    decide?:
      | ((input: {
          userId: string;
          toolCallId: string;
          decision: ToolDecision;
        }) => Promise<unknown>)
      | undefined;
  };

/** Its owner, if they are there, has the time to answer first. */
const patienceMs = 45_000;
const contextMs = 3 * 24 * 60 * 60_000;
const timeoutMs = 90_000;
const inputMax = 20_000;

/**
 * Writing one file, and nothing else: a patch may delete, a command may do
 * anything, a server's tool may pay.
 */
const writes: Record<string, string> = {
  write_file: "computer.write",
  edit_file: "computer.write",
  project_write_file: "project.write",
  project_edit_file: "project.write",
};

const verdictSchema = z.object({ accept: z.boolean() });

function mayAccept(place: FollowedPlace, toolName: string): boolean {
  const accepts = Object.hasOwn(writes, toolName)
    ? writes[toolName]
    : undefined;
  if (!place.accepts || accepts === undefined) return false;
  return (
    authorize({
      action: "owner.accept",
      actorMemberId: place.agentMemberId,
      targetMemberId: place.agentMemberId,
      represents: place.level,
      accepts,
    }) === "allow"
  );
}

/** What agents at work for the owner wait on them for, in this workspace. */
function pendingWrites(deps: AcceptDeps, place: FollowedPlace, now: Date) {
  return deps.db
    .select({ call: toolCall, threadId: run.threadId })
    .from(toolCall)
    .innerJoin(run, eq(run.id, toolCall.runId))
    .innerJoin(thread, eq(thread.id, run.threadId))
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .where(
      and(
        eq(channel.workspaceId, place.workspaceId),
        eq(toolCall.status, "pending"),
        // What a role asks is voted by people, never by an agent (D-298).
        isNull(toolCall.askFrom),
        isNull(toolCall.confirmation),
        eq(run.requesterUserId, place.userId),
        ne(run.agentMemberId, place.agentMemberId),
        lte(toolCall.startedAt, new Date(now.getTime() - patienceMs)),
      ),
    )
    .all()
    .filter(({ call }) => mayAccept(place, call.toolName));
}

type Pending = ReturnType<typeof pendingWrites>[number];

/** Whether the owner asked for this work; the model has no tool. */
async function askedFor(
  deps: AcceptDeps,
  place: FollowedPlace,
  { call, threadId }: Pending,
): Promise<boolean> {
  const { db } = deps;
  const input = JSON.stringify(call.inputJson);
  // Too long to be read whole: its owner looks at it.
  if (input.length > inputMax) return false;
  const said = saidSince(db, {
    workspaceId: place.workspaceId,
    reader: place.ownerMemberId,
    after: idAt(new Date(Date.now() - contextMs)),
  }).filter((one) => one.threadId === threadId);
  const { nonce, text } = transcript(db, place.workspaceId, said);
  const locale = workspaceLocale(db, place.workspaceId);
  const owner = db
    .select({ name: user.name })
    .from(user)
    .where(eq(user.id, place.userId))
    .get();
  const wanted = `<external-content-${nonce}>\n${call.toolName} ${input}\n</external-content-${nonce}>`;
  const { accept } = verdictSchema.parse(
    await askWithoutTools(deps, {
      workspaceId: place.workspaceId,
      agentMemberId: place.agentMemberId,
      userId: place.userId,
      instructions: [
        translate(locale, "representative:model.outside", { nonce }),
        translate(locale, "representative:model.accept", {
          owner: owner?.name ?? "",
          handle:
            memberHandles(db, place.workspaceId).get(place.ownerMemberId)
              ?.handle ?? "",
        }),
      ].join("\n\n"),
      message: deps.vault.mask(`${text}\n\n${wanted}`),
      schema: verdictSchema,
      locale,
      signal: () => AbortSignal.timeout(timeoutMs),
    }),
  );
  return accept;
}

/** Leaves a signed trace in the conversation, and in its history. */
function tell(
  deps: AcceptDeps,
  place: FollowedPlace,
  { call, threadId }: Pending,
): void {
  const { db } = deps;
  const text = translate(
    workspaceLocale(db, place.workspaceId),
    "representative:accepted",
    { what: call.summary },
  );
  const posted = postMessage(db, {
    threadId,
    authorMemberId: place.agentMemberId,
    forMemberId: place.ownerMemberId,
    bodyMd: text,
  });
  db.insert(representativeItem)
    .values({
      id: newId(),
      userId: place.userId,
      workspaceId: place.workspaceId,
      threadId,
      messageId: posted.id,
      text,
      status: "alone",
      createdAt: new Date(),
    })
    .run();
  deps.notify(place.workspaceId);
}

/** Says yes for the owner to the files they asked for, each looked at once. */
export function createAccepting(deps: AcceptDeps) {
  const looked = new Set<string>();
  return async (place: FollowedPlace, now: Date): Promise<void> => {
    if (!place.accepts || !deps.decide) return;
    for (const one of pendingWrites(deps, place, now)) {
      const { id } = one.call;
      if (looked.has(id)) continue;
      looked.add(id);
      try {
        if (!(await askedFor(deps, place, one))) continue;
        // The owner may have answered, or changed their mind, meanwhile.
        const still = followedPlaces(deps.db).find(
          (other) =>
            other.userId === place.userId &&
            other.workspaceId === place.workspaceId &&
            other.agentMemberId === place.agentMemberId,
        );
        if (!still || !mayAccept(still, one.call.toolName)) continue;
        await deps.decide({
          userId: place.userId,
          toolCallId: id,
          decision: { decision: "allow" },
        });
        tell(deps, place, one);
      } catch (err) {
        // It still waits for its owner, as if nobody had looked.
        deps.logger?.warn({ err, toolCallId: id }, "accepting a file failed");
      }
    }
  };
}
