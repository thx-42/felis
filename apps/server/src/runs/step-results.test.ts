import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ModelMessage } from "ai";
import { afterEach, expect, test } from "vitest";
import { openDatabase } from "../db/database.ts";
import type { ExecuteDeps, Job } from "./execute.ts";
import { ownResults } from "./step-results.ts";

let dir = "";
afterEach(() => rm(dir, { recursive: true, force: true }));

const call = (toolCallId: string, toolName: string) => ({
  type: "tool-call" as const,
  toolCallId,
  toolName,
  input: {},
});

test("a tool that was not offered is refused, a journaled one keeps its result", async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-step-"));
  const { db, close } = openDatabase(join(dir, "felis.db"));
  const steps: ModelMessage[] = [
    {
      role: "assistant",
      // The file was sent, then the computer went away: no longer offered.
      content: [call("1", "send_file"), call("2", "list_secrets")],
    },
  ];
  const results = await ownResults(
    { db } as ExecuteDeps,
    { workspaceId: "w" } as Job,
    steps,
    {
      memberId: "m",
      appearance: {} as never,
      header: {} as never,
      offered: [],
      offeredTools: new Set(),
    },
  );
  expect([...results.keys()]).toEqual(["2"]);
  close();
});
