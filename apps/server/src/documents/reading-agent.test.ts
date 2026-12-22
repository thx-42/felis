import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { openDatabase } from "../db/database.ts";
import { agent, handle, member, user, workspace } from "../db/schema.ts";
import { readerSeat } from "./reading-agent.ts";

let dir = "";
afterEach(() => rm(dir, { recursive: true, force: true }));

test("a workspace reads with its own agent, a personal one only for lack of it", async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-reader-"));
  const { db, close } = openDatabase(join(dir, "felis.db"));
  const now = new Date();
  db.insert(user)
    .values({
      id: "u",
      handle: "teo",
      name: "Teo",
      email: "teo@felis.test",
      createdAt: now,
      updatedAt: now,
    })
    .run();
  db.insert(workspace)
    .values({
      id: "w",
      name: "Home",
      icon: "home",
      locale: "en",
      timezone: "UTC",
      createdAt: now,
    })
    .run();
  const add = (id: string, ownerUserId?: string) => {
    db.insert(handle).values({ handle: id, agentId: id }).run();
    db.insert(agent)
      .values({ id, workspaceId: "w", handle: id, filePath: id, ownerUserId })
      .run();
    db.insert(member)
      .values({ id: `m-${id}`, workspaceId: "w", agentId: id, role: "member" })
      .run();
  };

  add("a-personal", "u");
  expect(readerSeat(db, "w")?.memberId).toBe("m-a-personal");
  add("b-shared");
  expect(readerSeat(db, "w")?.memberId).toBe("m-b-shared");
  close();
});
