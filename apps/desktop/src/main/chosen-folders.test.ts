import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { folderRoots } from "../../../spawner/src/folder-roots.ts";
import { ChosenFolders, shownPath } from "./chosen-folders.ts";

let dir: string;
let folders: ChosenFolders;
const file = () => join(dir, "folders.json");

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-folders-"));
  folders = new ChosenFolders(file());
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

test("a picked folder runs its project in felis-node once attached", async () => {
  const code = join(dir, "Factures 2026");
  await mkdir(code);
  const picked = await folders.pick(code);
  expect(picked.name).toBe("Factures 2026");

  await folders.attach(picked.ticket, "p1");
  // What felis-node reads from the same file.
  expect(folderRoots(join(dir, "base"), file()).rootOf("p1")).toBe(code);
  expect(await folders.list()).toEqual([
    { projectId: "p1", path: code, name: "Factures 2026" },
  ]);
});

test("a ticket serves once, and only a real folder gets one", async () => {
  const code = join(dir, "kumo-web");
  await mkdir(code);
  const picked = await folders.pick(code);
  await folders.attach(picked.ticket, "p1");
  await expect(folders.attach(picked.ticket, "p2")).rejects.toMatchObject({
    code: "ticket",
  });
  await writeFile(join(dir, "notes.txt"), "x");
  await expect(folders.pick(join(dir, "notes.txt"))).rejects.toMatchObject({
    code: "not-folder",
  });
});

test("forgetting a project leaves the folder and its files", async () => {
  const code = join(dir, "kumo-web");
  await mkdir(code);
  await writeFile(join(code, "README.md"), "hello");
  await folders.attach((await folders.pick(code)).ticket, "p1");
  await folders.forget("p1");
  expect(await folders.list()).toEqual([]);
  expect(await readFile(join(code, "README.md"), "utf8")).toBe("hello");
});

test("paths in the home folder read with ~", () => {
  expect(shownPath("/Users/teo/Code/x", "/Users/teo")).toBe("~/Code/x");
  expect(shownPath("/Volumes/Disk/x", "/Users/teo")).toBe("/Volumes/Disk/x");
});

test("attachments made at the same time all stay, even with a removal", async () => {
  const paths = ["a", "b", "c"].map((name) => join(dir, name));
  await Promise.all(paths.map((path) => mkdir(path)));
  const tickets = await Promise.all(paths.map((path) => folders.pick(path)));
  await folders.attach(tickets[2]?.ticket ?? "", "p3");
  await Promise.all([
    folders.attach(tickets[0]?.ticket ?? "", "p1"),
    folders.attach(tickets[1]?.ticket ?? "", "p2"),
    folders.forget("p3"),
  ]);
  const reopened = new ChosenFolders(file());
  expect((await reopened.list()).map((entry) => entry.projectId)).toEqual([
    "p1",
    "p2",
  ]);
});
