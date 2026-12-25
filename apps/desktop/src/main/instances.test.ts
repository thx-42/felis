import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { type Cipher, InstanceStore } from "./instances.ts";

/** Stands in for the keychain: reversible, and never the plain token. */
const cipher: Cipher = {
  encrypt: (plain) => Buffer.from([...plain].reverse().join(""), "utf8"),
  decrypt: (sealed) => [...sealed.toString("utf8")].reverse().join(""),
};

let folder: string;
let store: InstanceStore;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "felis-desktop-"));
  store = new InstanceStore(join(folder, "instances.json"), cipher);
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

test("a new Mac knows no instance", async () => {
  expect(await store.list()).toEqual([]);
  expect(await store.current()).toBeUndefined();
});

test("signing in remembers the instance, with its token sealed on disk", async () => {
  await store.signIn("https://kumo.studio", "old-token", 1);
  await store.signIn("https://felis.teo.dev", "secret-token", 2);

  expect(await store.current()).toEqual({
    origin: "https://felis.teo.dev",
    token: "secret-token",
  });
  expect((await store.list()).map((item) => item.origin)).toEqual([
    "https://felis.teo.dev",
    "https://kumo.studio",
  ]);
  const onDisk = await readFile(join(folder, "instances.json"), "utf8");
  expect(onDisk).not.toContain("secret-token");
});

test("signing out forgets the token but keeps the address", async () => {
  await store.signIn("https://felis.teo.dev", "secret-token", 1);
  await store.signOut("https://felis.teo.dev");
  expect(await store.current()).toBeUndefined();
  expect(await store.list()).toEqual([
    { origin: "https://felis.teo.dev", lastUsedAt: 1, signedIn: false },
  ]);
});

test("an instance left for another keeps its own token, until signed out", async () => {
  await store.signIn("https://a.test", "token-a", 1);
  await store.signIn("https://b.test", "token-b", 2);
  expect(await store.token("https://a.test")).toBe("token-a");
  await store.signOut("https://a.test");
  expect(await store.token("https://a.test")).toBeUndefined();
  expect(await store.token("https://never-seen.test")).toBeUndefined();
});

test("a sign-out and a sign-in at once are both kept", async () => {
  await store.signIn("https://a.test", "token-a", 1);
  await Promise.all([
    store.signOut("https://a.test"),
    store.signIn("https://b.test", "token-b", 2),
  ]);
  const reopened = new InstanceStore(join(folder, "instances.json"), cipher);
  expect((await reopened.current())?.origin).toBe("https://b.test");
  expect((await reopened.list()).map((item) => item.signedIn)).toEqual([
    true,
    false,
  ]);
});

test("without secure storage only the address survives a restart", async () => {
  const path = join(folder, "instances.json");
  const temporary = new InstanceStore(path, undefined);
  const origin = "https://example.org";
  await temporary.signIn(origin, "private-token", 1);
  expect(await readFile(path, "utf8")).not.toContain("private-token");
  expect(await store.current()).toBeUndefined();
  expect(await store.list()).toEqual([
    { origin, lastUsedAt: 1, signedIn: false },
  ]);
});
