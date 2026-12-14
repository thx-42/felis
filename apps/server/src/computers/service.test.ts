import { afterEach, beforeEach, expect, test } from "vitest";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { computer, member, workspace } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import type { SpawnerLink } from "./link.ts";
import { addComputer } from "./rows.ts";
import { createComputers } from "./service.ts";

let db: Database;
let cleanup: () => Promise<void>;
const workspaceId = newId();
const started: string[] = [];
const stopped: string[] = [];

/** A spawner that runs every command at once, on the computer named. */
const link = {
  request: async (request: { type: string; computerId: string }) => {
    if (request.type === "computer.start") started.push(request.computerId);
    if (request.type === "computer.stop") {
      stopped.push(request.computerId);
      return { state: "stopped" };
    }
    if (request.type === "exec") {
      return { exitCode: 0, stdout: request.computerId };
    }
    return { state: "running" };
  },
} as unknown as SpawnerLink;

function agentMember(): string {
  const id = newId();
  db.insert(member)
    .values({ id, workspaceId, agentId: newId(), role: "member" })
    .run();
  return id;
}

function service() {
  return createComputers({ db, link, notify: () => {}, graceMs: 0 });
}

const exec = (computers: ReturnType<typeof service>, agent: string) =>
  computers.access
    .exec(agent, { command: "hostname", timeoutMs: 1000 })
    .then((result) => result.stdout);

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
  started.length = 0;
  stopped.length = 0;
});

afterEach(() => cleanup());

test("the first agent to need a computer creates the workspace's first", async () => {
  const computers = service();
  const pixel = agentMember();
  const used = await exec(computers, pixel);
  expect(started).toEqual([used]);
  expect(computers.leases.heldBy(pixel)).toBe(used);
});

test("a second agent waits until the first is done, then takes the computer", async () => {
  const computers = service();
  const [pixel, lea] = [agentMember(), agentMember()];
  const first = await exec(computers, pixel);
  let second: string | undefined;
  const waiting = exec(computers, lea).then((id) => {
    second = id;
  });
  await Promise.resolve();
  expect(computers.leases.lineOf(workspaceId)).toEqual([lea]);
  expect(second).toBeUndefined();
  computers.turnEnded(pixel);
  await waiting;
  expect(second).toBe(first);
  expect(computers.leases.heldBy(lea)).toBe(first);
});

test("with two computers, two agents work at once; a third takes the first freed", async () => {
  const computers = service();
  addComputer(db, workspaceId);
  addComputer(db, workspaceId);
  const [a, b, c] = [agentMember(), agentMember(), agentMember()];
  const ofA = await exec(computers, a);
  const ofB = await exec(computers, b);
  expect(ofA).not.toBe(ofB);
  const ofC = exec(computers, c);
  computers.turnEnded(b);
  expect(await ofC).toBe(ofB);
});

test("an agent gets back the computer it used last when it is free", async () => {
  const computers = service();
  addComputer(db, workspaceId);
  addComputer(db, workspaceId);
  const [a, b] = [agentMember(), agentMember()];
  await exec(computers, a);
  const ofB = await exec(computers, b);
  computers.turnEnded(a);
  computers.turnEnded(b);
  expect(await exec(computers, b)).toBe(ofB);
});

test("an agent whose turn ends while it waits leaves the line", async () => {
  const computers = service();
  const [a, b] = [agentMember(), agentMember()];
  await exec(computers, a);
  const wait = exec(computers, b);
  computers.turnEnded(b);
  await expect(wait).rejects.toThrow();
  expect(computers.leases.lineOf(workspaceId)).toEqual([]);
});

test("adding a computer serves the line at once", async () => {
  const computers = service();
  const [a, b] = [agentMember(), agentMember()];
  const ofA = await exec(computers, a);
  const wait = exec(computers, b);
  addComputer(db, workspaceId);
  computers.added(workspaceId);
  const ofB = await wait;
  expect(ofB).not.toBe(ofA);
});

test("a computer in use cannot be deleted", async () => {
  const computers = service();
  const a = agentMember();
  const id = await exec(computers, a);
  await expect(computers.remove(workspaceId, id)).rejects.toThrow();
  computers.turnEnded(a);
  await computers.remove(workspaceId, id);
});

test("the sweep frees a computer once its agent stopped acting", async () => {
  const computers = service();
  const [a, b] = [agentMember(), agentMember()];
  await exec(computers, a);
  const wait = exec(computers, b);
  await computers.sweep(Date.now() + 1);
  await wait;
  expect(computers.leases.heldBy(b)).toBeDefined();
});

test("an idle computer stays on while a human watches its screen", async () => {
  const computers = service();
  const computerId = addComputer(db, workspaceId);
  await computers.control(computerId, "start");
  const later = () => Date.now() + 16 * 60_000;
  const closeFirst = computers.watch(computerId);
  const closeSecond = computers.watch(computerId);
  computers.takeOver(computerId, true);

  closeFirst();
  await computers.sweep(later());
  expect(stopped).toEqual([]);
  expect(computers.takenOver(computerId)).toBe(true);

  closeSecond();
  expect(computers.takenOver(computerId)).toBe(false);
  // The delay starts when the last screen closes.
  await computers.sweep();
  expect(stopped).toEqual([]);
  await computers.sweep(later());
  expect(stopped).toEqual([computerId]);
});

test("opening the screen of a long unused computer does not stop it", async () => {
  const computers = service();
  const computerId = addComputer(db, workspaceId);
  db.update(computer)
    .set({ lastUsedAt: new Date(0) })
    .run();
  const close = computers.watch(computerId);
  await computers.control(computerId, "start");
  await computers.sweep();
  close();
  await computers.sweep();
  expect(stopped).toEqual([]);
});
