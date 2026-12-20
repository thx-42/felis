import {
  handoverAnswerSchema,
  type Message,
  markReadSchema,
  type PostMessage,
  postMessageSchema,
  threadProjectSchema,
  toolDecisionSchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { Logger } from "pino";
import type { Masker } from "../activity/record.ts";
import { mayAnswer, maySteer } from "../agents/personal-guard.ts";
import { checkArtifacts } from "../artifacts/artifact-mention.ts";
import { artifactOver } from "../artifacts/chat-thread.ts";
import { isMakingThread } from "../artifacts/making.ts";
import { checkCards } from "../board/card-mention.ts";
import { writersIn } from "../chat/access.ts";
import { wearAnswer } from "../chat/answer-look.ts";
import { listDms, openDm } from "../chat/dms.ts";
import { isHandleAvailable } from "../chat/handles.ts";
import { mentionedAgents } from "../chat/mentions.ts";
import { postMessage } from "../chat/post-message.ts";
import { checkProjects, threadProject } from "../chat/project-thread.ts";
import { nameFromFirstWords } from "../chat/thread-titles.ts";
import { markRead, threadMember, threadWriter } from "../chat/threads.ts";
import { checkUploads } from "../chat/uploads.ts";
import type { Database } from "../db/database.ts";
import { member, message } from "../db/schema.ts";
import { fileSentUploads } from "../documents/file-on-arrival.ts";
import { AppError } from "../errors.ts";
import { waitingRun } from "../runs/decisions.ts";
import { sendNow, workingRun } from "../runs/held.ts";
import { jobOf } from "../runs/job.ts";
import type { RunService } from "../runs/service.ts";
import { threadState } from "../runs/state.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** The agent whose message is answered wakes up, as a mention would. */
function repliedAgent(
  db: Database,
  threadId: string,
  replyToId: string | undefined,
): string[] {
  if (replyToId === undefined) return [];
  const answered = db
    .select({ author: message.authorMemberId, agentId: member.agentId })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(and(eq(message.id, replyToId), eq(message.threadId, threadId)))
    .get();
  if (!answered) {
    throw new AppError("NOT_FOUND", "api:errors.replyNotFound");
  }
  return answered.agentId ? writersIn(db, threadId, [answered.author]) : [];
}

/** A human writes: the agents it names answer, or the principal (D-048). */
export function postHumanMessage(
  db: Database,
  runs: RunService,
  input: PostMessage & { userId: string; threadId: string },
): Message {
  const { userId, threadId, bodyMd, mentions, replyToId } = input;
  const author = threadWriter(db, userId, threadId);
  const named = mentions
    ? mentionedAgents(db, author.workspaceId, mentions)
    : [];
  if (mentions) {
    checkUploads(db, author, mentions.files);
    checkArtifacts(db, { ...author, userId }, mentions.artifacts);
    checkCards(db, author, mentions.cards);
    checkProjects(db, author, mentions.projects ?? []);
  }
  // An agent that may only read the room could never answer (D-230).
  if (writersIn(db, threadId, named).length !== named.length) {
    throw new AppError("MENTION_INVALID", "api:errors.mentionedAgentNotInRoom");
  }
  const agents = [
    ...new Set([...repliedAgent(db, threadId, replyToId), ...named]),
  ];
  // While an agent works, the message waits for it: at its next step, or once
  // its task is done. Only the other agents it names queue up.
  for (const id of agents) {
    if (!mayAnswer(db, id, userId)) {
      throw new AppError("AGENT_OWNER_ONLY", "api:errors.agentOwnerOnly");
    }
  }
  // A question left open comes first: the message answers it, even while
  // another agent of the room works.
  const runId = waitingRun(db, threadId)
    ? undefined
    : workingRun(db, runs.runningIn(threadId));
  // What reaches a run at work directs it: only who may, does.
  const delivery =
    runId && !maySteer(db, runId, userId) ? "later" : (input.delivery ?? "now");
  nameFromFirstWords(db, threadId, bodyMd);
  const posted = postMessage(db, {
    threadId,
    authorMemberId: author.id,
    bodyMd,
    replyToId,
    ...(mentions && { mentions }),
    ...(runId && { during: { runId, delivery } }),
  });
  runs.signals.notify(author.workspaceId);
  if (runId) {
    const working = jobOf(db, runId).agentMemberId;
    runs.steer(
      threadId,
      agents.filter((agent) => agent !== working),
    );
  } else {
    runs.respond(threadId, { messageId: posted.id, bodyMd, userId }, agents);
  }
  return posted;
}

/** A message from the app: a newborn first wears the cat it was answered with. */
async function received(
  db: Database,
  runs: RunService,
  input: PostMessage & { userId: string; threadId: string },
): Promise<Message> {
  const { look, ...sent } = input;
  threadWriter(db, sent.userId, sent.threadId);
  await wearAnswer(db, sent.threadId, { bodyMd: sent.bodyMd, look });
  return postHumanMessage(db, runs, sent);
}

type Arrival = { dataDir: string; vault: Masker; logger?: Logger | undefined };

/** Posts a message, then files the uploads it sends (D-301). */
async function postAndFile(
  db: Database,
  runs: RunService,
  arrival: Arrival,
  input: PostMessage & { userId: string; threadId: string },
): Promise<Message> {
  const posted = await received(db, runs, input);
  await fileSentUploads(
    {
      db,
      dataDir: arrival.dataDir,
      masker: arrival.vault,
      logger: arrival.logger,
    },
    {
      threadId: input.threadId,
      messageId: posted.id,
      authorMemberId: posted.authorMemberId,
    },
    input.mentions?.files ?? [],
  );
  return posted;
}

export function chatRoutes(db: Database, runs: RunService, arrival: Arrival) {
  return new Hono<SessionEnv>()
    .get("/threads/:id/messages", (context) =>
      context.json(
        threadState(db, context.var.userId, context.req.param("id")),
      ),
    )
    .post("/threads/:id/messages", jsonBody(postMessageSchema), async (c) => {
      const posted = await postAndFile(db, runs, arrival, {
        userId: c.var.userId,
        threadId: c.req.param("id"),
        ...c.req.valid("json"),
      });
      return c.json(posted, 201);
    })
    .post("/messages/:id/now", (context) => {
      const messageId = context.req.param("id");
      const threadId = db
        .select({ threadId: message.threadId })
        .from(message)
        .where(eq(message.id, messageId))
        .get()?.threadId;
      if (threadId === undefined) {
        throw new AppError("NOT_FOUND", "api:errors.messageNotWaiting");
      }
      const { userId } = context.var;
      const author = threadWriter(db, userId, threadId);
      if (!sendNow(db, { messageId, authorMemberId: author.id, userId })) {
        throw new AppError("NOT_FOUND", "api:errors.messageNotWaiting");
      }
      runs.signals.notify(author.workspaceId);
      return context.json({ ok: true });
    })
    .post(
      "/tool-calls/:id/decision",
      jsonBody(toolDecisionSchema),
      async (context) => {
        await runs.decide({
          userId: context.var.userId,
          toolCallId: context.req.param("id"),
          decision: context.req.valid("json"),
        });
        return context.json({ ok: true });
      },
    )
    .post("/threads/:id/read", jsonBody(markReadSchema), (context) => {
      markRead(
        db,
        context.var.userId,
        context.req.param("id"),
        context.req.valid("json").messageId,
      );
      return context.json({ ok: true });
    })
    .post("/agents/:id/dm", (context) =>
      context.json(openDm(db, context.var.userId, context.req.param("id"))),
    )
    .get("/dms", (context) =>
      context.json({ dms: listDms(db, context.var.userId) }),
    )
    .get("/handles/:handle", (context) =>
      context.json({
        available: isHandleAvailable(db, context.req.param("handle")),
      }),
    );
}

/**
 * A conversation no list shows leads to its page: a project's to the IDE
 * (D-160), an artifact's to the artifact (D-241).
 */
export function threadProjectRoutes(db: Database) {
  return new Hono<SessionEnv>().get("/threads/:id/project", (context) => {
    const threadId = context.req.param("id");
    threadMember(db, context.var.userId, threadId);
    const projectId = threadProject(db, threadId)?.id ?? null;
    const forArtifact = isMakingThread(db, threadId);
    // Born elsewhere, its conversation is read over that place (D-245).
    const artifact = artifactOver(db, threadId);
    const found = { projectId, forArtifact, artifact };
    return context.json(threadProjectSchema.parse(found));
  });
}

/** Passing a question (D-046), or saying how a hand-over went (D-102). */
export function questionRoutes(runs: RunService) {
  return new Hono<SessionEnv>()
    .post("/threads/:id/skip-question", async (context) => {
      await runs.skip({
        threadId: context.req.param("id"),
        userId: context.var.userId,
      });
      return context.json({ ok: true });
    })
    .post(
      "/threads/:id/handover",
      jsonBody(handoverAnswerSchema),
      (context) => {
        runs.handover({
          threadId: context.req.param("id"),
          userId: context.var.userId,
          outcome: context.req.valid("json").outcome,
        });
        return context.json({ ok: true });
      },
    );
}
