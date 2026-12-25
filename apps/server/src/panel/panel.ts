import type { Panel, PanelNeed, ToolCall } from "@felis/shared";
import { and, desc, eq, gte, inArray, isNull, or } from "drizzle-orm";
import { readableAgentFile } from "../agents/agent-store.ts";
import { maySteer } from "../agents/personal-guard.ts";
import { heartbeats } from "../api/agenda.ts";
import { readsThread, threadPlace, writesIn } from "../chat/access.ts";
import { readCard } from "../chat/card.ts";
import type { Database } from "../db/database.ts";
import { agent, member, message, run } from "../db/schema.ts";
import { agendaItems } from "../proactive/agenda.ts";
import { runDoing } from "../runs/journal.ts";
import { threadToolCalls } from "../runs/tool-calls.ts";
import { roleAsksFor } from "./role-needs.ts";

/** How many finished runs the panel lists. */
const keptDone = 5;
const dayMs = 86_400_000;

type Seat = typeof member.$inferSelect;
type Row = typeof run.$inferSelect;
type Place = NonNullable<ReturnType<typeof threadPlace>>;
type Found = { row: Row; place: Place; seat: Seat };
type PanelAgent = Panel["working"][number]["agent"];
type Faces = Map<string, PanelAgent>;

/** How far back a question left on a card still counts as waiting. */
const askedDays = 3;

/** The runs still going, and those ended since, that this seat may read. */
function runsFor(db: Database, seat: Seat, since: Date): Found[] {
  const rows = db
    .select({ run })
    .from(run)
    .innerJoin(member, eq(member.id, run.agentMemberId))
    .where(
      and(
        eq(member.workspaceId, seat.workspaceId),
        or(
          inArray(run.status, ["running", "waiting"]),
          and(inArray(run.status, ["done", "error"]), gte(run.endedAt, since)),
        ),
      ),
    )
    .orderBy(desc(run.id))
    .all();
  return rows.flatMap(({ run: row }) => {
    const place = threadPlace(db, row.threadId);
    if (place === undefined || !readsThread(db, place, seat.id)) return [];
    return [{ row, place, seat }];
  });
}

/** Name and face of each agent of these runs, from their files; gone agents left out. */
async function facesOf(db: Database, memberIds: string[]) {
  if (memberIds.length === 0) return new Map<string, PanelAgent>();
  const rows = db
    .select({ memberId: member.id, path: agent.filePath })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(and(inArray(member.id, memberIds), isNull(agent.retiredAt)))
    .all();
  const faces = await Promise.all(
    rows.map(async ({ memberId, path }) => {
      const file = await readableAgentFile(path);
      if (!file) return [];
      const { name, appearance } = file.header;
      return [[memberId, { memberId, name, appearance }] as const];
    }),
  );
  return new Map(faces.flat());
}

/** The run's ids and face, or nothing for an agent that is gone. */
function about(faces: Faces, { row, seat }: Found, userId: string) {
  const who = faces.get(row.agentMemberId);
  return (
    who && {
      runId: row.id,
      threadId: row.threadId,
      workspaceId: seat.workspaceId,
      agent: who,
      mine: row.requesterUserId === userId,
    }
  );
}

/** What the agent asked: the card to tick, else its last words. */
function question(db: Database, row: Row) {
  // The run's own last words: others may have written since.
  const last = db
    .select()
    .from(message)
    .where(and(eq(message.threadId, row.threadId), eq(message.runId, row.id)))
    .orderBy(desc(message.id))
    .get();
  if (last === undefined || last.hidden) return undefined;
  const card = readCard(last.card);
  const asked = card && "question" in card ? card.question : last.bodyMd;
  return {
    card: card?.kind === "choices" ? card : undefined,
    question: asked.slice(0, 500),
    at: last.createdAt,
  };
}

/** What waits for this reader: each call to decide, or the question asked. */
function needsOf(
  db: Database,
  faces: Faces,
  found: Found,
  userId: string,
): PanelNeed[] {
  const { row, place, seat } = found;
  const base = about(faces, found, userId);
  if (
    base === undefined ||
    !writesIn(db, place.channel, seat.id) ||
    !maySteer(db, row.id, userId)
  ) {
    return [];
  }
  const pending = threadToolCalls(db, row.threadId).filter(
    (call: ToolCall) => call.runId === row.id && call.status === "pending",
  );
  // A role's ask waits for its deciders, never for its asker (D-298).
  if (pending.length > 0) {
    return pending
      .filter((call) => !call.role)
      .map((call) => ({
        ...base,
        kind: "approval",
        at: call.startedAt,
        call,
      }));
  }
  const asked = question(db, row);
  if (asked === undefined) return [];
  const at = asked.at.toISOString();
  return [
    {
      ...base,
      kind: "question",
      at,
      card: asked.card,
      question: asked.question,
    },
  ];
}

/**
 * A card of choices the agent left as the last word of a conversation: its run
 * is over, yet it still waits for an answer (only one that waits on its run is
 * "waiting").
 */
function openCard(db: Database, faces: Faces, found: Found, userId: string) {
  const { row, place, seat } = found;
  const base = about(faces, found, userId);
  if (
    base === undefined ||
    !writesIn(db, place.channel, seat.id) ||
    !maySteer(db, row.id, userId)
  ) {
    return [];
  }
  const last = db
    .select()
    .from(message)
    .where(eq(message.threadId, row.threadId))
    .orderBy(desc(message.id))
    .get();
  const card = last ? readCard(last.card) : null;
  if (
    last?.hidden ||
    last?.runId !== row.id ||
    card?.kind !== "choices" ||
    card.dismissed
  ) {
    return [];
  }
  const at = last.createdAt.toISOString();
  return [
    { ...base, kind: "question" as const, at, card, question: card.question },
  ];
}

async function nextPlanned(db: Database, seats: Seat[], userId: string) {
  const now = new Date();
  const range = { from: now, to: new Date(now.getTime() + dayMs) };
  const planned = await Promise.all(
    seats.map(async ({ workspaceId, id: memberId }) => {
      const beats = await heartbeats(db, workspaceId);
      return agendaItems(db, workspaceId, range, (id) => beats.get(id), {
        memberId,
        userId,
      })
        .filter((item) => item.kind !== "run" && new Date(item.start) > now)
        .map(({ title, start }) => ({ title, start, workspaceId }));
    }),
  );
  return (
    planned.flat().sort((a, b) => a.start.localeCompare(b.start))[0] ?? null
  );
}

/** One line per conversation: its latest run that ended. */
function doneOf(faces: Faces, found: Found[], userId: string): Panel["done"] {
  const seen = new Set<string>();
  const ended = found
    .filter(({ row }) => row.status === "done" || row.status === "error")
    .sort((a, b) => Number(b.row.endedAt) - Number(a.row.endedAt));
  return ended
    .flatMap((entry) => {
      const { row, place } = entry;
      const base = about(faces, entry, userId);
      if (!base || !row.endedAt || seen.has(row.threadId)) return [];
      seen.add(row.threadId);
      const failed = row.status === "error";
      const endedAt = row.endedAt.toISOString();
      return [{ ...base, title: place.thread.title, failed, endedAt }];
    })
    .slice(0, keptDone);
}

/** The role asks the reader decides, wherever they were asked. */
async function roleNeedsOf(db: Database, seats: Seat[]): Promise<PanelNeed[]> {
  const asks = seats.flatMap((seat) =>
    roleAsksFor(db, seat).map((ask) => ({ ...ask, seat })),
  );
  const faces = await facesOf(db, [
    ...new Set(asks.map(({ row }) => row.agentMemberId)),
  ]);
  return asks.flatMap(({ call, row, seat }) => {
    const shown = threadToolCalls(db, row.threadId).find(
      (one) => one.id === call.id,
    );
    const who = faces.get(row.agentMemberId);
    if (!shown || !who) return [];
    // A decider may not read the asker's conversation: no argument, no output.
    const { input: _input, ...bare } = shown;
    const safe = { ...bare, output: null };
    const { id: runId, threadId } = row;
    // Someone else asked: the reader only decides.
    const where = { runId, threadId, agent: who, mine: false };
    const at = shown.startedAt;
    const workspaceId = seat.workspaceId;
    return [{ ...where, workspaceId, kind: "approval", at, call: safe }];
  });
}

export async function readPanel(
  db: Database,
  userId: string,
  since: Date,
): Promise<Panel> {
  const seats = db.select().from(member).where(eq(member.userId, userId)).all();
  const found = seats.flatMap((seat) => runsFor(db, seat, since));
  const recent = new Date(Date.now() - askedDays * dayMs);
  const ended = seats
    .flatMap((seat) => runsFor(db, seat, recent))
    .filter(({ row }) => row.status === "done");
  const faces = await facesOf(db, [
    ...new Set([...found, ...ended].map(({ row }) => row.agentMemberId)),
  ]);
  const working = found
    .filter(({ row }) => row.status === "running")
    .flatMap((entry) => {
      const base = about(faces, entry, userId);
      if (!base) return [];
      const { row, place } = entry;
      const doing = runDoing(db, row.id);
      const startedAt = row.startedAt.toISOString();
      return [{ ...base, title: place.thread.title, doing, startedAt }];
    });
  const waiting = found
    .filter(({ row }) => row.status === "waiting")
    .flatMap((entry) => needsOf(db, faces, entry, userId));
  const counted = new Set(waiting.map((need) => need.runId));
  const left = ended
    .filter(({ row }) => !counted.has(row.id))
    .flatMap((entry) => openCard(db, faces, entry, userId));
  const forRoles = await roleNeedsOf(db, seats);
  const needs = [...waiting, ...left, ...forRoles].sort((a, b) =>
    a.at.localeCompare(b.at),
  );
  return {
    needs,
    working,
    done: doneOf(faces, found, userId),
    next: await nextPlanned(db, seats, userId),
  };
}
