import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { createReset, resetIfAsked } from "./reset.ts";

const quiet = { warn: () => undefined };
let server: Awaited<ReturnType<typeof createSignedInApp>> | undefined;
let dir: string | undefined;

afterEach(async () => {
  await server?.cleanup();
  server = undefined;
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

async function filledDataDir(): Promise<string> {
  dir = await mkdtemp(join(tmpdir(), "felis-reset-"));
  await writeFile(join(dir, "felis.db"), "rows");
  await mkdir(join(dir, "files", "agent"), { recursive: true });
  await writeFile(join(dir, "files", "agent", "notes.md"), "# notes");
  return dir;
}

test("a start-up empties the data folder only once a reset was asked", async () => {
  const data = await filledDataDir();
  expect(await resetIfAsked(data, quiet)).toBe(false);
  expect((await readdir(data)).sort()).toEqual(["felis.db", "files"]);
  await writeFile(join(data, "reset.requested"), "");
  expect(await resetIfAsked(data, quiet)).toBe(true);
  expect(await readdir(data)).toEqual([]);
});

test("the administrator's reset leaves the marker and stops the server", async () => {
  const stop = vi.fn();
  server = await createSignedInApp({
    reset: ({ db, dataDir }) =>
      createReset({
        db,
        dataDir,
        links: undefined,
        logger: quiet,
        parent: undefined,
        stop,
      }),
  });
  const { browser, dataDir } = server;
  const other = await server.signInSecondAccount();
  const refused = await other.post("/api/instance/reset", { confirm: "reset" });
  expect(refused.status).toBe(403);
  const unsaid = await browser.post("/api/instance/reset", {});
  expect(unsaid.status).toBe(400);
  expect(stop).not.toHaveBeenCalled();
  const asked = await browser.post("/api/instance/reset", { confirm: "reset" });
  expect(asked.status).toBe(202);
  await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce());
  expect(existsSync(join(dataDir, "reset.requested"))).toBe(true);
});

test("run by the Mac app, the reset is left to the app", async () => {
  const data = await filledDataDir();
  const postMessage = vi.fn();
  const stop = vi.fn();
  server = await createSignedInApp();
  createReset({
    db: server.db,
    dataDir: data,
    links: undefined,
    logger: quiet,
    parent: { postMessage },
    stop,
  }).start();
  await vi.waitFor(() =>
    expect(postMessage).toHaveBeenCalledWith({ ask: "reset" }),
  );
  expect(stop).not.toHaveBeenCalled();
  expect(existsSync(join(data, "reset.requested"))).toBe(false);
});
