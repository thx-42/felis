import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createFolderProjects } from "./folder-projects.ts";
import { folderRoots } from "./folder-roots.ts";

const projectId = "test-project";
let base: string;
beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "felis-background-"));
});
afterEach(() => rm(base, { recursive: true, force: true }));

test("a server left in the background goes with the project", async () => {
  const projects = createFolderProjects(base, folderRoots(base));
  await projects.start({
    projectId,
    image: "ignored",
    cpus: 1,
    memoryBytes: 512 * 1024 * 1024,
    pids: 128,
    gvisor: false,
    localNetwork: false,
  });
  const started = await projects.exec({
    projectId,
    command: "sleep 300 > /dev/null 2>&1 & echo $!",
    timeoutMs: 5_000,
  });
  const pid = Number(started.stdout.trim());
  const alive = () => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  expect(alive()).toBe(true);
  await projects.stop(projectId);
  await vi.waitFor(() => expect(alive()).toBe(false), 5_000);
});
