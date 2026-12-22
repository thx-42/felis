import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { upload } from "../api/testing-documents.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { configureReading, enqueueReading, idle } from "./reading-queue.ts";

let cleanup: (() => Promise<void>) | undefined;

afterEach(async () => {
  await idle();
  if (cleanup) {
    await cleanup();
    cleanup = undefined;
  }
});

test("reads up to 10 documents in parallel and waits for all in idle()", async () => {
  const server = await createSignedInApp();
  cleanup = server.cleanup;
  const { ws, agentId } = await workspaceWithMoka(server);
  const base = `/api/workspaces/${ws}/library`;

  let inFlight = 0;
  let maxInFlight = 0;
  const readPaths: string[] = [];
  const gates: Array<() => void> = [];

  configureReading(server.db, async ({ path }) => {
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    readPaths.push(path);
    await new Promise<void>((resolve) => {
      gates.push(resolve);
      if (gates.length === 10 || readPaths.length > 10) {
        for (const release of gates.splice(0)) release();
      }
    });
    inFlight -= 1;
    return {
      readerMemberId: agentId,
      reading: {
        title: null,
        type: "Note",
        date: null,
        summary: `Summary for ${path}`,
        data: [],
        events: [],
        relations: [],
        parties: [],
        followUp: null,
      },
    };
  });

  for (let i = 1; i <= 12; i += 1) {
    const bytes = new TextEncoder().encode(`Hello document content ${i}`);
    await upload(server.browser, base, `doc-${i}.txt`, "text/plain", bytes);
  }
  await idle();

  expect(maxInFlight).toBe(10);
  expect(readPaths).toHaveLength(12);
});

test("never reads the same file concurrently when re-enqueued mid-read", async () => {
  const server = await createSignedInApp();
  cleanup = server.cleanup;
  const { ws, agentId } = await workspaceWithMoka(server);
  const base = `/api/workspaces/${ws}/library`;

  let activeForFile = 0;
  let maxForFile = 0;
  let calls = 0;
  let releaseFirst: (() => void) | undefined;
  let firstStarted: ((path: string) => void) | undefined;
  const firstStartedPromise = new Promise<string>((resolve) => {
    firstStarted = resolve;
  });

  configureReading(server.db, async ({ path }) => {
    calls += 1;
    activeForFile += 1;
    maxForFile = Math.max(maxForFile, activeForFile);
    if (calls === 1) {
      firstStarted?.(path);
      await new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
    }
    activeForFile -= 1;
    return {
      readerMemberId: agentId,
      reading: {
        title: null,
        type: "Note",
        date: null,
        summary: `Pass ${calls} for ${path}`,
        data: [],
        events: [],
        relations: [],
        parties: [],
        followUp: null,
      },
    };
  });

  const bytes = new TextEncoder().encode("Same file content");
  await upload(server.browser, base, "same.txt", "text/plain", bytes);
  const filePath = await firstStartedPromise;
  enqueueReading({ db: server.db, dataDir: server.dataDir }, ws, filePath);
  releaseFirst?.();
  await idle();

  expect(maxForFile).toBe(1);
  expect(calls).toBe(2);
});
