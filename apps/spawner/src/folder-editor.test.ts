import type { ChildProcess } from "node:child_process";
import { chmod, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createFolderEditors, editorSocket } from "./folder-editor.ts";
import { killGroup } from "./folder-exec.ts";

let dir: string;
let savedPath: string | undefined;
const children = new Set<ChildProcess>();

/** A stand-in code-server: answers /healthz on the address it is given. */
const fake = `#!${process.execPath}
const http = require("node:http");
const at = process.argv[process.argv.indexOf("--socket") + 1];
http.createServer((_, reply) => reply.end("ok")).listen(at);
`;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-editor-"));
  await writeFile(join(dir, "code-server"), fake);
  await chmod(join(dir, "code-server"), 0o755);
  savedPath = process.env.PATH;
  process.env.PATH = `${dir}:${savedPath}`;
});
afterEach(async () => {
  for (const child of children) killGroup(child, "SIGTERM");
  children.clear();
  process.env.PATH = savedPath;
  await rm(dir, { recursive: true, force: true });
});

test("starts one editor per project, once, where no other account can reach it", async () => {
  const editors = createFolderEditors(dir);
  const started = async (projectId: string) => {
    const result = await editors.start({ projectId, folder: dir, children });
    if (!("port" in result)) throw new Error("the editor did not start");
    return result;
  };
  const one = await started("a");
  const again = await started("a");
  const other = await started("b");
  expect(again.port).toBe(one.port);
  expect(one.root).toBe(dir);
  expect(other.port).not.toBe(one.port);
  await expect(fetch(`http://127.0.0.1:${one.port}/healthz`)).rejects.toThrow();
  const socket = editorSocket(one.port) ?? "";
  expect((await stat(dirname(socket))).mode & 0o077).toBe(0);
  expect(editorSocket(other.port)).not.toBe(socket);
  expect(children.size).toBe(2);
});

test("without code-server, downloads it and says how far it is", async () => {
  process.env.PATH = "/usr/bin:/bin";
  const editors = createFolderEditors(dir, [], async () => ({
    installing: { done: 10, total: 40 },
  }));
  expect(
    await editors.start({ projectId: "a", folder: dir, children }),
  ).toEqual({ installing: { done: 10, total: 40 } });
  expect(children.size).toBe(0);
});
