import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentFile } from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { serializeAgentFile } from "./agent-file.ts";
import { agentFilePath, readAgentFile, writeAgentFile } from "./agent-store.ts";
import { createDefaultAgent } from "./default-agent.ts";

const model = { provider: "opencode-go", model: "deepseek-v4.1-flash" };

let dataDir: string;
let workspaceId: string;

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "felis-agents-"));
  workspaceId = randomUUID();
});

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true });
});

test("builds the agent path inside the workspace", () => {
  expect(agentFilePath(dataDir, workspaceId, "minou")).toBe(
    join(dataDir, "workspaces", workspaceId, "agents", "minou.md"),
  );
});

test.each(["../minou", "Minou", "a", "min ou", "minou.md"])(
  "rejects the invalid handle %s",
  (handle) => {
    expect(() => agentFilePath(dataDir, workspaceId, handle)).toThrowError(
      /handle/,
    );
  },
);

test("rejects a workspace id that is not a UUID", () => {
  expect(() => agentFilePath(dataDir, "../../etc", "minou")).toThrowError(
    /identifiant d’espace/,
  );
});

test("writes then reads an agent file, creating the folders", async () => {
  const file = createDefaultAgent(model);
  const filePath = agentFilePath(dataDir, workspaceId, file.header.handle);
  await writeAgentFile(filePath, file);
  expect(await readAgentFile(filePath)).toEqual(file);
  expect(await readFile(filePath, "utf8")).toBe(serializeAgentFile(file));
});

test("reports a missing agent file", async () => {
  const filePath = agentFilePath(dataDir, workspaceId, "minou");
  await expect(readAgentFile(filePath)).rejects.toMatchObject({
    code: "AGENT_FILE_NOT_FOUND",
  });
});

test("refuses an invalid file without overwriting the existing one", async () => {
  const file = createDefaultAgent(model);
  const filePath = agentFilePath(dataDir, workspaceId, file.header.handle);
  await writeAgentFile(filePath, file);
  const before = await readFile(filePath, "utf8");
  const invalid: AgentFile = {
    ...file,
    header: {
      ...file.header,
      appearance: { ...file.header.appearance, hue: 400 },
    },
  };
  await expect(writeAgentFile(filePath, invalid)).rejects.toMatchObject({
    code: "AGENT_FILE_INVALID",
  });
  expect(await readFile(filePath, "utf8")).toBe(before);
});
