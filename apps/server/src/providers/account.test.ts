import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { member, provider, user, workspace } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { accountFor } from "./account.ts";
import { lendAccount, lendSpaceAccounts } from "./lend.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
const now = new Date();

function person(id: string) {
  const { db } = database;
  db.insert(user)
    .values({
      id,
      name: id,
      email: `${id}@test.invalid`,
      handle: id,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  place(`${id}-space`, [id], id);
}

function place(id: string, people: string[], ownerUserId?: string) {
  const { db } = database;
  db.insert(workspace)
    .values({
      id,
      name: id,
      icon: "",
      locale: "fr",
      timezone: "UTC",
      ownerUserId,
      createdAt: now,
    })
    .run();
  for (const userId of people) {
    db.insert(member)
      .values({
        id: `${id}-${userId}`,
        workspaceId: id,
        userId,
        role: "member",
      })
      .run();
  }
}

function connect(id: string, workspaceId: string, preset = "chatgpt") {
  const { db } = database;
  db.insert(provider)
    .values({ id, workspaceId, preset, name: preset, baseUrl: "" })
    .run();
}

const find = (id: string) => {
  const row = database.db
    .select()
    .from(provider)
    .where(eq(provider.id, id))
    .get();
  if (!row) throw new Error(`no provider ${id}`);
  return row;
};

beforeEach(async () => {
  database = await createTestDatabase();
  person("teo");
  person("lea");
  place("house", ["teo", "lea"]);
  connect("teo-gpt", "teo-space");
});

afterEach(() => database.cleanup());

const lend = (ownerOnly: boolean) =>
  lendAccount(database.db, "teo", "house", {
    providerId: "teo-gpt",
    ownerOnly,
  });

test("an account lent to its owner alone sends others to their own", () => {
  const lent = lend(true);
  expect(accountFor(database.db, lent, "teo").id).toBe("teo-gpt");
  // Work nobody asked for runs on the owner's account (D-213).
  expect(accountFor(database.db, lent, undefined).id).toBe("teo-gpt");
  // Someone without an account, from a messaging app, is not nobody.
  for (const other of ["lea", null]) {
    expect(() => accountFor(database.db, lent, other)).toThrow(
      expect.objectContaining({ code: "PROVIDER_PRIVATE" }),
    );
  }
  connect("lea-gpt", "lea-space");
  expect(accountFor(database.db, lent, "lea").id).toBe("lea-gpt");
});

test("an account lent to its owner alone still serves a space of one human", () => {
  place("den", ["teo"]);
  const lent = lendAccount(database.db, "teo", "den", {
    providerId: "teo-gpt",
    ownerOnly: true,
  });
  expect(accountFor(database.db, lent, undefined).id).toBe("teo-gpt");
});

test("an account lent to everyone, or the workspace's own, serves all", () => {
  expect(accountFor(database.db, lend(false), "lea").id).toBe("teo-gpt");
  connect("house-claude", "house", "claude");
  expect(accountFor(database.db, find("house-claude"), "lea").id).toBe(
    "house-claude",
  );
});

test("only one's own accounts can be lent, and they leave with their owner", () => {
  expect(() =>
    lendAccount(database.db, "lea", "house", {
      providerId: "teo-gpt",
      ownerOnly: false,
    }),
  ).toThrow(expect.objectContaining({ code: "NOT_FOUND" }));
  const lent = lend(false);
  database.db.delete(member).where(eq(member.id, "house-teo")).run();
  expect(() => accountFor(database.db, lent, "lea")).toThrow();
  database.db.delete(provider).where(eq(provider.id, "teo-gpt")).run();
  expect(() => find(lent.id)).toThrow("no provider");
});

test("the first workspace uses the first run's accounts, for their owner", () => {
  place("work", ["teo"]);
  lendSpaceAccounts(database.db, "teo", "work");
  expect(
    database.db
      .select()
      .from(provider)
      .where(eq(provider.workspaceId, "work"))
      .all(),
  ).toMatchObject([
    { name: "chatgpt", lentFromId: "teo-gpt", ownerOnly: true },
  ]);
  expect(find("teo-gpt").workspaceId).toBe("teo-space");
});
