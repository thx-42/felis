// The scene of the representative's tests: two workspaces and a colleague.
import {
  createAgentResponseSchema,
  type RepresentLevel,
  representReportSchema,
  workspaceSchema,
} from "@felis/shared";
import { and, eq, isNotNull } from "drizzle-orm";
import pino from "pino";
import { createSignedInApp } from "../api/testing.ts";
import { noMentions } from "../chat/mentions.ts";
import { postMessage } from "../chat/post-message.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { channel, member, run, thread, toolCall, user } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createRepresentatives } from "./watch.ts";

/** A model answering each question with the next answer given, and what it read. */
function askedModel() {
  const answers: unknown[] = [];
  const read: string[] = [];
  const modelFactory = () => {
    const { model } = sequenceModel([{ text: "Salut." }], answers[0] ?? {});
    const generate = model.doGenerate.bind(model);
    model.doGenerate = async (options) => {
      answers.shift();
      read.push(JSON.stringify(options.prompt));
      return generate(options);
    };
    return model;
  };
  const next = (...given: unknown[]) => {
    answers.splice(0, answers.length, ...given);
    read.length = 0;
  };
  return { modelFactory, next, read };
}

type Server = Awaited<ReturnType<typeof createSignedInApp>>;

/** Pixel, the owner's personal agent, at home in the first workspace. */
async function twoWorkspaces(server: Server) {
  const { ws: home } = await workspaceWithMoka(server);
  const made = await server.browser.post("/api/workspaces", {
    name: "Atelier",
    icon: "A",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  const work = workspaceSchema.parse(await made.json()).id;
  const born = await server.browser.post(`/api/workspaces/${home}/agents`, {
    personal: true,
    handle: "pixel",
    name: "Pixel",
    description: "",
    appearance: { hue: 10, pattern: "solid" },
    provider: "deepseek",
    model: "deepseek-chat",
    body: "Tu es Pixel.",
  });
  const agentId = createAgentResponseSchema.parse(await born.json()).id;
  await server.runs.idle();
  return { home, work, agentId };
}

function colleague(db: Database, workspaceId: string): string {
  const userId = newId();
  const id = newId();
  const now = new Date();
  db.insert(user)
    .values({
      id: userId,
      name: "Karim",
      email: "karim@example.test",
      handle: "karim",
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  db.insert(member).values({ id, workspaceId, userId, role: "member" }).run();
  return id;
}

function openRoom(
  db: Database,
  input: {
    workspaceId: string;
    ownerId: string;
    name: string;
    restricted: boolean;
  },
): string {
  const { workspaceId, name, restricted } = input;
  const row = { id: newId(), createdAt: new Date() };
  const id = newId();
  db.insert(channel)
    .values({ ...row, workspaceId, kind: "room", name, restricted })
    .run();
  db.insert(thread)
    .values({
      ...row,
      id,
      channelId: row.id,
      title: name,
      isMain: true,
      createdByMemberId: input.ownerId,
    })
    .run();
  return id;
}

const seatIn = (db: Database, workspaceId: string, is: ReturnType<typeof eq>) =>
  db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.workspaceId, workspaceId), is))
    .get()?.id ?? "";

const userOf = (db: Database, memberId: string) =>
  db
    .select({ id: member.userId })
    .from(member)
    .where(eq(member.id, memberId))
    .get()?.id ?? "";

/** Karim's seat becomes an agent's, at work for the owner and waiting on them. */
export function agentWaits(
  db: Database,
  who: { threadId: string; agentMemberId: string; userId: string },
) {
  const runId = newId();
  const { threadId, agentMemberId, userId } = who;
  db.update(member)
    .set({ userId: null, agentId: newId() })
    .where(eq(member.id, agentMemberId))
    .run();
  db.insert(run)
    .values({
      id: runId,
      threadId,
      agentMemberId,
      status: "waiting",
      providerId: "none",
      model: "none",
      requesterUserId: userId,
      startedAt: new Date(),
    })
    .run();
  return {
    runId,
    asks: (question: string, options: string[] = []) =>
      postMessage(db, {
        threadId,
        authorMemberId: agentMemberId,
        bodyMd: question,
        runId,
        card: { kind: "choices", question, options, multiple: false },
      }),
    wants(toolName: string, input: object): string {
      const id = newId();
      db.insert(toolCall)
        .values({
          id,
          runId,
          threadId,
          callId: id,
          toolName,
          inputJson: input,
          summary: "devis.md",
          verdict: "ask",
          status: "pending",
          startedAt: new Date(),
        })
        .run();
      return id;
    },
  };
}

/** The watch, and what it told the rest of the server. */
function watching(
  server: Server,
  modelFactory: ReturnType<typeof askedModel>["modelFactory"],
) {
  const posted: string[] = [];
  const alerts: string[][] = [];
  const answered: string[][] = [];
  const decided: string[] = [];
  const watch = createRepresentatives({
    db: server.db,
    vault: server.vault,
    dataDir: server.dataDir,
    modelFactory,
    logger: pino({ level: "silent" }),
    notify: () => undefined,
    onPosted: (threadId) => posted.push(threadId),
    onAnswered: (threadId, { bodyMd, userId: by }) =>
      answered.push([threadId, bodyMd, by]),
    decide: async ({ toolCallId }) => decided.push(toolCallId),
    onUrgent: (userId, threadId, { title, body }) =>
      alerts.push([userId, threadId, title, body]),
  });
  return { watch, posted, alerts, answered, decided };
}

export async function representScene() {
  const { modelFactory, next, read } = askedModel();
  const server = await createSignedInApp({ modelFactory });
  const { db } = server;
  const { home, work, agentId } = await twoWorkspaces(server);
  const ownerId = seatIn(db, work, isNotNull(member.userId));
  const pixelId = seatIn(db, work, eq(member.agentId, agentId));
  const karimId = colleague(db, work);

  const room = (name: string, restricted = false) =>
    openRoom(db, { workspaceId: work, ownerId, name, restricted });
  const say = (threadId: string, authorMemberId: string, bodyMd: string) =>
    postMessage(db, {
      threadId,
      authorMemberId,
      bodyMd,
      mentions: {
        ...noMentions,
        members: authorMemberId === karimId ? [ownerId] : [],
      },
    });
  const { watch, ...told } = watching(server, modelFactory);
  const put = (path: string, body: object) =>
    server.browser.get(`/api/representative${path}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const report = async () =>
    representReportSchema.parse(
      await (await server.browser.get("/api/representative/report")).json(),
    );
  /** Pixel follows the second workspace only, this far. */
  async function follow(level: RepresentLevel): Promise<void> {
    await put("", { agentId });
    await put(`/places/${home}`, { level: "none" });
    await put(`/places/${work}`, { level });
  }
  const userId = userOf(db, ownerId);
  const people = { userId, agentId, ownerId, pixelId, karimId };
  const acts = {
    room,
    say,
    ...told,
    watch,
    put,
    follow,
    report,
    next,
    read,
  };
  return { server, db, home, work, ...people, ...acts };
}
