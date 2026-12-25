import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { writeAgentFile } from "./agent-store.ts";
import { changeAgentFile } from "./change-agent-file.ts";
import { createDefaultAgent } from "./default-agent.ts";
import {
  forgetInstructions,
  instructionVersions,
} from "./instruction-versions.ts";

let folder: string;
let path: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "felis-versions-"));
  path = join(folder, "minou.md");
  await writeAgentFile(path, {
    ...createDefaultAgent({ provider: "p", model: "m" }),
    body: "Un",
  });
});
afterEach(() => rm(folder, { recursive: true, force: true }));

const tell = (body: string) =>
  changeAgentFile(path, (now) => ({ ...now, body }));
const bodies = async () =>
  (await instructionVersions(path)).map((one) => one.body);

test("keeps what the agent was told before, the latest first", async () => {
  await Promise.all([tell("Deux"), tell("Trois")]);
  await tell("Trois");
  expect(await bodies()).toEqual(["Deux", "Un"]);
  await changeAgentFile(path, (now) => ({
    ...now,
    header: { ...now.header, name: "Mistigri" },
  }));
  expect(await bodies()).toHaveLength(2);
});

test("keeps thirty of them, and none once the agent is gone", async () => {
  for (let index = 0; index < 32; index += 1) await tell(`Version ${index}`);
  expect(await bodies()).toHaveLength(30);
  await forgetInstructions(path);
  expect(await readdir(folder)).toEqual(["minou.md"]);
});
