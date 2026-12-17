import { eq } from "drizzle-orm";
import { z } from "zod";
import { threadPlace } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { agent, member, run } from "../db/schema.ts";
import type { LiveStart } from "./live.ts";
import type { SentStep } from "./recorder.ts";
import { composition, sentMessageSchema } from "./trace-sizes.ts";

type Job = { runId: string; threadId: string; agentMemberId: string };

/** Who runs a step, where, and what it sent, for the live tab (D-277). */
export function liveStart(
  db: Database,
  job: Job,
  sent: SentStep,
  tools: unknown,
): LiveStart {
  const place = threadPlace(db, job.threadId);
  const handle = db
    .select({ handle: agent.handle })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.id, job.agentMemberId))
    .get()?.handle;
  const model = db
    .select({ model: run.model })
    .from(run)
    .where(eq(run.id, job.runId))
    .get()?.model;
  const sizes = composition({
    instructions: sent.instructions,
    pieces: sent.pieces,
    tools,
    messages: z.array(sentMessageSchema).parse(sent.messages),
    inputTokens: null,
  });
  return {
    runId: job.runId,
    threadId: job.threadId,
    title: place?.thread.title ?? "",
    channel: place?.channel.kind === "room" ? place.channel.name : null,
    agent: handle ?? job.agentMemberId,
    model: model ?? "",
    composition: sizes.composition,
  };
}
