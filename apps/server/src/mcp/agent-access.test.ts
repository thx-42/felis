import { randomBytes } from "node:crypto";
import pino from "pino";
import { afterEach, expect, test, vi } from "vitest";
import { createTestDatabase } from "../db/testing.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { createVault } from "../vault/vault.ts";
import { createMcpAccess, type McpAccess } from "./agent-access.ts";

let access: McpAccess | undefined;
let database: Awaited<ReturnType<typeof createTestDatabase>> | undefined;

afterEach(async () => {
  await access?.close();
  await database?.cleanup();
  access = undefined;
  database = undefined;
});

async function setUp(): Promise<McpAccess> {
  database = await createTestDatabase();
  const registry = createSecretRegistry();
  const vault = createVault({
    db: database.db,
    key: randomBytes(32),
    registry,
  });
  access = createMcpAccess({
    db: database.db,
    vault,
    registry,
    logger: pino({ level: "silent" }),
    origin: "https://felis.example.test",
  });
  return access;
}

const image = { mimeType: "image/png", data: "AA==" };

test("keeps at most a bounded number of screenshots and expires old ones", async () => {
  const mcp = await setUp();
  for (let index = 0; index < 65; index += 1) {
    mcp.keepImages(`call-${index}`, [image]);
  }
  expect(mcp.takeImages("call-0")).toEqual([]);
  expect(mcp.takeImages("call-64")).toEqual([image]);
  vi.useFakeTimers();
  try {
    mcp.keepImages("fresh", [image]);
    vi.advanceTimersByTime(5 * 60_000 + 1);
    expect(mcp.takeImages("fresh")).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});

test("taking or discarding images frees them", async () => {
  const mcp = await setUp();
  mcp.keepImages("first", [image]);
  expect(mcp.takeImages("first")).toEqual([image]);
  expect(mcp.takeImages("first")).toEqual([]);
  mcp.keepImages("second", [image]);
  mcp.discardImages(["second"]);
  expect(mcp.takeImages("second")).toEqual([]);
});
