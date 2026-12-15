import type { SeatUsage } from "@felis/shared";
import { afterEach, beforeEach, vi } from "vitest";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { channel, member, run, thread, workspace } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { AppError } from "../errors.ts";
import { findSeat, seatsIn } from "./agent-seats.ts";
import type { SpawnerLink } from "./link.ts";
import { createComputers } from "./service.ts";

/** Agents' seats for tests: a real database, a spawner that always obeys. */
export const workspaceId = newId();

export let db: Database;
let cleanup: () => Promise<void>;
/** What the spawner is asked and answers, anew for each test. */
export const spawner = {
  /** What it was asked to change, in order. */
  asked: [] as string[],
  usage: [] as SeatUsage[],
  /** Computers whose container stopped without felis. */
  stopped: new Set<string>(),
  /** Times the workspace was told that something changed. */
  told: 0,
};

/** A spawner that does everything at once. */
const link = {
  request: async (request: {
    type: string;
    seat?: { number: number };
    seats?: number[];
    computerId?: string;
  }) => {
    if (spawner.stopped.has(request.computerId ?? "")) {
      if (request.type === "computer.inspect") return { state: "stopped" };
      if (request.type !== "computer.start") {
        throw new AppError("COMPUTER_NOT_FOUND", "computers:errors.notFound");
      }
      spawner.stopped.delete(request.computerId ?? "");
    }
    if (request.type === "computer.usage") return { seats: spawner.usage };
    if (request.type === "exec") {
      return { exitCode: 0, stdout: String(request.seat?.number) };
    }
    const seats = request.seats ? ` ${request.seats.join()}` : "";
    spawner.asked.push(`${request.type.replace("computer.", "")}${seats}`);
    return {
      state: request.type === "computer.stop" ? "stopped" : "running",
    };
  },
} as unknown as SpawnerLink;

export function agentMember(): { memberId: string; agentId: string } {
  const [memberId, agentId] = [newId(), newId()];
  db.insert(member)
    .values({ id: memberId, workspaceId, agentId, role: "member" })
    .run();
  return { memberId, agentId };
}

/** Its run stops until someone answers it. */
export function waitForHuman({ memberId }: { memberId: string }): void {
  const [channelId, threadId] = [newId(), newId()];
  db.insert(channel).values({ id: channelId, workspaceId, kind: "dm" }).run();
  db.insert(thread)
    .values({
      id: threadId,
      channelId,
      title: "",
      createdByMemberId: memberId,
      createdAt: new Date(),
    })
    .run();
  db.insert(run)
    .values({
      id: newId(),
      threadId,
      agentMemberId: memberId,
      status: "waiting",
      providerId: "",
      model: "m",
      startedAt: new Date(),
    })
    .run();
}

export const service = () =>
  createComputers({
    db,
    link,
    notify: () => {
      spawner.told += 1;
    },
    graceMs: 0,
  });
type Service = ReturnType<typeof service>;

/** The agent runs a command; tells the number of its seat. */
export const act = async (
  computers: Service,
  { memberId }: { memberId: string },
) =>
  (await computers.access.exec(memberId, { command: "ls", timeoutMs: 1000 }))
    .stdout;

export const asleep = (computerId: string) =>
  seatsIn(db, computerId)
    .filter((seat) => seat.asleepAt !== null)
    .map((seat) => seat.number)
    .sort();

export function seatOf(computerId: string, { memberId }: { memberId: string }) {
  const seat = findSeat(db, computerId, memberId);
  if (!seat) throw new Error("The agent has no seat there.");
  return seat;
}

/** A new database and spawner for each test of the file that calls it. */
export function freshSeats(): void {
  beforeEach(async () => {
    ({ db, cleanup } = await createTestDatabase());
    db.insert(workspace)
      .values({
        id: workspaceId,
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
        createdAt: new Date(),
      })
      .run();
    spawner.asked = [];
    spawner.usage = [];
    spawner.stopped = new Set();
    spawner.told = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
    return cleanup();
  });
}
