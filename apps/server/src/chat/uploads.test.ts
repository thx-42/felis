import { afterEach, beforeEach, expect, test } from "vitest";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { channel, thread, upload } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { type Ids, seedWorkspace } from "../gateway/testing-db.ts";
import { listUploads } from "./uploads.ts";

let db: Database;
let cleanup: () => Promise<void>;
let ids: Ids;
beforeEach(async () => {
  ({ db, cleanup } = await createTestDatabase());
  ids = seedWorkspace(db);
});
afterEach(() => cleanup());

function send(threadId: string | null, name: string, at: number): void {
  db.insert(upload)
    .values({
      id: newId(),
      workspaceId: ids.ws,
      threadId,
      memberId: ids.leaMemberId,
      name,
      mediaType: "text/plain",
      size: 1,
      createdAt: new Date(at),
    })
    .run();
}

test("a file stays offered however many private ones came after it", () => {
  const channelId = newId();
  const threadId = newId();
  db.insert(channel)
    .values({
      id: channelId,
      workspaceId: ids.ws,
      kind: "dm",
      dmMemberId: ids.leaMemberId,
      principalAgentMemberId: ids.mokaMemberId,
    })
    .run();
  db.insert(thread)
    .values({
      id: threadId,
      channelId,
      title: "Privé",
      createdByMemberId: ids.leaMemberId,
      createdAt: new Date(),
    })
    .run();
  send(null, "commun.txt", 1);
  for (let i = 0; i < 230; i++) send(threadId, `prive-${i}.txt`, 10 + i);
  const names = (userId: string) =>
    listUploads(db, userId, ids.ws).map((file) => file.name);
  expect(names(ids.ownerUserId)).toEqual(["commun.txt"]);
  expect(names(ids.leaUserId)).toHaveLength(50);
});
