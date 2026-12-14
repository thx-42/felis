// Several agents in one computer: their seats, their sleep, their usage (D-242).
import { eq } from "drizzle-orm";
import { expect, test, vi } from "vitest";
import { member } from "../db/schema.ts";
import { userNameOf } from "./agent-seats.ts";
import { addComputer } from "./rows.ts";
import {
  act,
  agentMember,
  asleep,
  db,
  freshSeats,
  seatOf,
  service,
  spawner,
  waitForHuman,
  workspaceId,
} from "./seats-testing.ts";
import { usageOf } from "./usage.ts";

const MINUTE = 60_000;
const MIB = 1024 * 1024;

freshSeats();

test("agents work side by side, each at its own seat", async () => {
  const computers = service();
  const id = addComputer(db, workspaceId);
  const [milo, nox] = [agentMember(), agentMember()];
  const seats = await Promise.all([act(computers, milo), act(computers, nox)]);
  expect(seats).toEqual(["1", "2"]);
  expect(await act(computers, milo)).toBe("1");
  expect(computers.leases.holdersOf(workspaceId, id)).toHaveLength(2);
  expect(spawner.asked).toEqual(["start"]);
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
  expect(spawner.asked).toEqual(["start", "sleep 1"]);

  closeScreen();
  await computers.sweep(Date.now() + 6 * MINUTE);
  expect(asleep(id)).toEqual([1, 2]);
  expect(spawner.asked).toEqual(["start", "sleep 1", "sleep 2", "stop"]);
  expect(computers.stateOf(id)).toBe("stopped");

  await act(computers, milo);
  expect(spawner.asked.at(-1)).toBe("start");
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
  expect(spawner.asked).toEqual(["start"]);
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
  spawner.told = 0;
  closeScreen();
  await paused;
  expect(computers.takenOver(seat.id)).toBe(false);
  // The page that still says « you have control » reads it again.
  expect(spawner.told).toBeGreaterThan(0);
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
  spawner.usage = [sample(1, 1000, true), sample(2, 500, true)];
  await computers.sweep(at);
  await hold();
  spawner.usage = [sample(1, 4000, true), sample(2, 600, true)];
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
