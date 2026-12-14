// What changes without the agent: its rights, its computer, felis itself (D-242).
import { expect, test, vi } from "vitest";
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
  workspaceId,
} from "./seats-testing.ts";
import { usageOf } from "./usage.ts";

const MIB = 1024 * 1024;

freshSeats();

test("taken away from the computer while a human holds its screen, it does not act there", async () => {
  const computers = service();
  const id = addComputer(db, workspaceId);
  const milo = agentMember();
  await act(computers, milo);
  const seat = seatOf(id, milo);
  const closeScreen = computers.watch(seat.id);
  computers.takeOver(seat, true);
  const refused = expect(act(computers, milo)).rejects.toMatchObject({
    code: "NO_COMPUTER",
  });
  await vi.waitFor(() =>
    expect(computers.leases.heldBy(milo.memberId)).toBe(id),
  );
  computers.restrict(milo.memberId, []);
  closeScreen();
  await refused;
  await vi.waitFor(() => expect(asleep(id)).toEqual([1]));
});

test("a computer that stopped by itself starts again, the others still counted", async () => {
  const computers = service();
  const [first, second] = [
    addComputer(db, workspaceId, { memoryMb: 512 }),
    addComputer(db, workspaceId),
  ];
  const [milo, nox] = [agentMember(), agentMember()];
  await act(computers, milo);
  await computers.wake(second, nox.memberId);
  spawner.stopped.add(first);
  spawner.usage = [{ seat: 1, memoryBytes: MIB, cpuMs: 700, browser: false }];
  await computers.sweep();
  expect(computers.stateOf(first)).toBe("stopped");
  expect(asleep(first)).toEqual([1]);
  const { entries } = usageOf(db, workspaceId, [nox.agentId]);
  expect(entries[0]?.cpuMs).toBe(700);
  expect(await act(computers, milo)).toBe("1");
  expect(computers.stateOf(first)).toBe("running");
});

test("after a restart, an agent finds its computer and nothing is counted twice", async () => {
  const before = service();
  const [first, second] = [
    addComputer(db, workspaceId),
    addComputer(db, workspaceId),
  ];
  const [milo, nox] = [agentMember(), agentMember()];
  await act(before, milo);
  spawner.usage = [{ seat: 1, memoryBytes: MIB, cpuMs: 5000, browser: true }];
  await before.sweep();

  const after = service();
  after.onStates([{ computerId: first, state: "running" }]);
  await after.sweep();
  const { entries } = usageOf(db, workspaceId, [milo.agentId]);
  expect(entries[0]?.cpuMs).toBe(5000);
  // Someone works in the other one: Milo's files are still in the first.
  await after.leases.acquire(workspaceId, nox.memberId, [second]);
  await act(after, milo);
  expect(after.leases.heldBy(milo.memberId)).toBe(first);
});
