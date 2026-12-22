import { sql } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { documentText } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { checkpoint, READING_CONTRACT_VERSION } from "./reading-checkpoint.ts";

const workspaceId = "00000000-0000-4000-8000-000000000001";
const path = "documents/long.txt";
const text = "X".repeat(22000);

let database: Awaited<ReturnType<typeof createTestDatabase>> | undefined;

afterEach(async () => {
  await database?.cleanup();
  database = undefined;
});

function reading(summary: string) {
  return {
    reading: {
      title: "Long letter",
      type: "letter",
      date: null,
      summary,
      data: [],
      events: [],
      relations: [],
      parties: [],
      followUp: null,
    },
    readerMemberId: "member-1",
  };
}

test("a checkpoint from an older reading contract is invalidated", async () => {
  database = await createTestDatabase();
  const { db } = database;
  db.insert(documentText)
    .values({
      libraryKey: workspaceId,
      path,
      status: "pending",
      text,
      addedAt: new Date(),
    })
    .run();
  const input = {
    db,
    dataDir: "/unused",
    target: workspaceId,
    path,
    name: "long.txt",
    text,
  };
  const first = reading("First contract");
  const second = reading("Current contract");
  let calls = 0;
  const reader = async () => {
    calls += 1;
    return calls === 1 ? first : second;
  };
  const old = checkpoint(reader, input, READING_CONTRACT_VERSION - 1);
  expect(await old(0)).toEqual(first);
  expect(await old(0)).toEqual(first);
  expect(calls).toBe(1);
  const current = checkpoint(reader, input);
  expect(await current(0)).toEqual(second);
  expect(calls).toBe(2);
  expect(
    db.get(
      sql`SELECT count(*) AS count FROM reading_part WHERE path=${path} AND part=0`,
    ),
  ).toEqual({ count: 1 });
});
