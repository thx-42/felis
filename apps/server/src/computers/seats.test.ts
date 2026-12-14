// Several agents in one computer: their seats, their sleep, their usage (D-241).
import type { SeatUsage } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { channel, member, run, thread, workspace } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { findSeat, seatsIn, userNameOf } from "./agent-seats.ts";
import type { SpawnerLink } from "./link.ts";
import { addComputer } from "./rows.ts";
import { createComputers } from "./service.ts";
import { usageOf } from "./usage.ts";

const workspaceId = newId();
const MINUTE = 60_000;
const MIB = 1024 * 1024;

let db: Database;
let cleanup: () => Promise<void>;
/** What the spawner was asked to change, in order. */
let asked: string[];
let usage: SeatUsage[];

/** A spawner that does everything at once. */
const link = {
  request: async (request: {
    type: string;
    seat?: { number: number };
    seats?: number[];
  }) => {
    if (request.type === "computer.usage") return { seats: usage };
    if (request.type === "exec") {
      return { exitCode: 0, stdout: String(request.seat?.number) };
    }
    const seats = request.seats ? ` ${request.seats.join()}` : "";
    asked.push(`${request.type.replace("computer.", "")}${seats}`);
    return {
      state: request.type === "computer.stop" ? "stopped" : "running",
    };
  },
} as unknown as SpawnerLink;

function agentMember(): { memberId: string; agentId: string } {
  const [memberId, agentId] = [newId(), newId()];
  db.insert(member)
    .values({ id: memberId, workspaceId, agentId, role: "member" })
    .run();
  return { memberId, agentId };
}

/** Its run stops until someone answers it. */
function waitForHuman({ memberId }: { memberId: string }): void {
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

const service = () =>
  createComputers({ db, link, notify: () => {}, graceMs: 0 });
type Service = ReturnType<typeof service>;

/** The agent runs a command; tells the number of its seat. */
const act = async (computers: Service, { memberId }: { memberId: string }) =>
  (await computers.access.exec(memberId, { command: "ls", timeoutMs: 1000 }))
    .stdout;

const asleep = (computerId: string) =>
  seatsIn(db, computerId)
    .filter((seat) => seat.asleepAt !== null)
    .map((seat) => seat.number)
    .sort();

function seatOf(computerId: string, { memberId }: { memberId: string }) {
  const seat = findSeat(db, computerId, memberId);
  if (!seat) throw new Error("The agent has no seat there.");
  return seat;
}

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
  asked = [];
  usage = [];
});

afterEach(() => {
  vi.useRealTimers();
  return cleanup();
});

test("agents work side by side, each at its own seat", async () => {
  const computers = service();
  const id = addComputer(db, workspaceId);
  const [milo, nox] = [agentMember(), agentMember()];
  const seats = await Promise.all([act(computers, milo), act(computers, nox)]);
  expect(seats).toEqual(["1", "2"]);
  expect(await act(computers, milo)).toBe("1");
  expect(computers.leases.holdersOf(workspaceId, id)).toHaveLength(2);
  expect(asked).toEqual(["start"]);
});

test("a deleted agent never leaves its files to the next one", async () => {
  const computers = service();
  addComputer(db, workspaceId);
  const milo = agentMember();
  await act(computers, milo);
  computers.turnEnded(milo.memberId);
  db.delete(member).where(eq(member.id, milo.memberId)).run();
  expect(await act(computers, agentMember())).toBe("2");
});

test("an unused agent falls asleep, then its computer once all are", async () => {
  const computers = service();
  const id = addComputer(db, workspaceId, { sleepAfterMinutes: 5 });
  const [milo, nox] = [agentMember(), agentMember()];
  await act(computers, milo);
  await act(computers, nox);
  computers.turnEnded(milo.memberId);
  const closeScreen = computers.watch(seatOf(id, nox).id);
  computers.turnEnded(nox.memberId);

  await computers.sweep(Date.now() + 4 * MINUTE);
  expect(asleep(id)).toEqual([]);
  // Someone looks at Nox's screen: only Milo falls asleep.
  await computers.sweep(Date.now() + 6 * MINUTE);
  expect(asleep(id)).toEqual([1]);
  expect(asked).toEqual(["start", "sleep 1"]);

  closeScreen();
  await computers.sweep(Date.now() + 6 * MINUTE);
  expect(asleep(id)).toEqual([1, 2]);
  expect(asked).toEqual(["start", "sleep 1", "sleep 2", "stop"]);
  expect(computers.stateOf(id)).toBe("stopped");

  await act(computers, milo);
  expect(asked.at(-1)).toBe("start");
  expect(asleep(id)).toEqual([2]);
});

test("what an agent asks a human to finish stays open an hour", async () => {
  const computers = service();
  const id = addComputer(db, workspaceId, { sleepAfterMinutes: 5 });
  const milo = agentMember();
  await act(computers, milo);
  waitForHuman(milo);
  computers.turnEnded(milo.memberId);
  const at = Date.now();
  vi.useFakeTimers({ toFake: ["Date"], now: at + 50 * MINUTE });
  await computers.sweep();
  expect(asleep(id)).toEqual([]);
  vi.setSystemTime(at + 61 * MINUTE);
  await computers.sweep();
  expect(asleep(id)).toEqual([1]);
});

test("a computer set never to sleep stays on", async () => {
  const computers = service();
  const id = addComputer(db, workspaceId, { sleepAfterMinutes: null });
  const milo = agentMember();
  await act(computers, milo);
  computers.turnEnded(milo.memberId);
  await computers.sweep(Date.now() + 600 * MINUTE);
  expect(asleep(id)).toEqual([]);
  expect(asked).toEqual(["start"]);
});

test("an agent coming to a full computer puts the idlest to sleep", async () => {
  const computers = service();
  // Room for two.
  const id = addComputer(db, workspaceId, { memoryMb: 1024 });
  const [milo, nox, ada] = [agentMember(), agentMember(), agentMember()];
  await act(computers, milo);
  await act(computers, nox);
  await expect(computers.wake(id, ada.memberId)).rejects.toMatchObject({
    code: "COMPUTER_FULL",
  });
  computers.turnEnded(nox.memberId);
  await act(computers, ada);
  expect(asleep(id)).toEqual([2]);
});

test("a human holding one screen only pauses that agent", async () => {
  const computers = service();
  const id = addComputer(db, workspaceId);
  const [milo, nox] = [agentMember(), agentMember()];
  await act(computers, milo);
  const seat = seatOf(id, milo);
  const closeScreen = computers.watch(seat.id);
  computers.takeOver(seat, true);
  let done = false;
  const paused = act(computers, milo).then(() => {
    done = true;
  });
  await act(computers, nox);
  expect(done).toBe(false);
  closeScreen();
  await paused;
  expect(computers.takenOver(seat.id)).toBe(false);
});

test("adds up what each agent takes, day by day", async () => {
  const computers = service();
  addComputer(db, workspaceId);
  const [milo, nox] = [agentMember(), agentMember()];
  await act(computers, milo);
  await act(computers, nox);
  computers.turnEnded(nox.memberId);
  const at = Date.now();
  vi.useFakeTimers({ toFake: ["Date"], now: at });
  const sample = (seat: number, cpuMs: number, browser: boolean) => ({
    seat,
    memoryBytes: 100 * seat * MIB,
    cpuMs,
    browser,
  });
  // A run keeps Milo at work between two sweeps.
  const hold = () => act(computers, milo);
  usage = [sample(1, 1000, true), sample(2, 500, true)];
  await computers.sweep(at);
  await hold();
  usage = [sample(1, 4000, true), sample(2, 600, true)];
  vi.setSystemTime(at + 30_000);
  await hold();
  await computers.sweep(at + 29_999);
  const ids = [milo.agentId, nox.agentId];
  const { days, entries } = usageOf(db, workspaceId, ids, at);
  expect(days).toHaveLength(28);
  const of = (agentId: string) =>
    entries.find((entry) => entry.agentId === agentId);
  expect(of(milo.agentId)).toMatchObject({
    activeMs: 29_999,
    browserMs: 29_999,
    cpuMs: 4000,
  });
  expect((of(milo.agentId)?.memoryBytes ?? 0) / MIB).toBeCloseTo(100, 1);
  // Nox was done: its open browser counts as memory, not as work.
  expect(of(nox.agentId)).toMatchObject({ activeMs: 0, awakeMs: 29_999 });
});

test("a handle becomes a user name Linux accepts", () => {
  expect(userNameOf("Élodie_2")).toBe("elodie2");
  expect(userNameOf("7-nains")).toBe("nains");
  expect(userNameOf("猫")).toBe("agent");
});
