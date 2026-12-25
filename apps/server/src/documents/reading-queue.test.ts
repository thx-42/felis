import { workspaceSchema } from "@felis/shared";
import { APICallError } from "ai";
import { afterEach, expect, test, vi } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { upload } from "../api/testing-documents.ts";
import { libraryKey } from "../library/note-file.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { whenProviderAnswers } from "./provider-pause.ts";
import {
  configureReading,
  enqueueReading,
  idle,
  quiet,
} from "./reading-queue.ts";
import { documentReadingSchema } from "./reading-types.ts";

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

test("a provider that refuses one workspace never stops the files of another", async () => {
  const server = await createSignedInApp();
  cleanup = server.cleanup;
  const refused = await workspaceWithMoka(server);
  const created = await server.browser.post("/api/workspaces", {
    name: "Bureau",
    icon: "B",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  const other = workspaceSchema.parse(await created.json()).id;
  const read: string[] = [];
  let answers = false;
  const reading = documentReadingSchema.parse({
    type: "Note",
    date: null,
    summary: "Une note.",
    data: [],
    parties: [],
    followUp: null,
  });
  configureReading(server.db, ({ target }) =>
    whenProviderAnswers(
      libraryKey(target),
      async () => {
        if (target === refused.ws && !answers)
          throw new APICallError({
            message: "quota reached",
            url: "http://model.test",
            requestBodyValues: {},
            statusCode: 402,
            responseHeaders: { "retry-after": "2" },
          });
        read.push(libraryKey(target));
        return { readerMemberId: refused.agentId, reading };
      },
      () => undefined,
    ),
  );
  const add = (ws: string, name: string) =>
    upload(
      server.browser,
      `/api/workspaces/${ws}/library`,
      name,
      "text/plain",
      new TextEncoder().encode(name),
    );
  // More than there are places: they would all be taken by files that wait.
  for (let i = 0; i < 12; i += 1) await add(refused.ws, `refused-${i}.txt`);
  await add(other, "other.txt");
  await vi.waitFor(() => expect(read).toEqual([other]), 1500);
  await quiet();
  answers = true;
  await idle();
  expect(read.filter((key) => key === refused.ws)).toHaveLength(12);
}, 15_000);
