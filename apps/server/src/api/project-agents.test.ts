import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agentEditsSchema, type ProjectAgentRight } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import type { ScriptedStep } from "../runs/testing.ts";
import {
  type AgentSetup,
  call,
  startWithAgent,
} from "./project-agent-testing.ts";
import { initRepository, sh } from "./project-git-testing.ts";

let setup: AgentSetup;
const extra: string[] = [];

/** A project with its agent Moka, given `right`, then driven by `steps`. */
async function withAgent(right: ProjectAgentRight, steps: ScriptedStep[]) {
  const started = await startWithAgent(right, steps);
  setup = started.setup;
  return started;
}

afterEach(async () => {
  await setup.cleanup();
  for (const dir of extra.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

test("an agent without a right is offered no project tool and not told of the project", async () => {
  const { say, script } = await withAgent("none", [{ text: "Ok." }]);
  await say("Bonjour.");
  const offered = script().model.doStreamCalls[0]?.tools ?? [];
  expect(offered.map((tool) => tool.name)).not.toContain("project_bash");
  expect(script().prompts[0]).not.toContain("kumo-web");
});

test("a reader reads, searches and lists, but authorize() refuses its writes", async () => {
  const { say, script } = await withAgent("read", [
    call("project_read_file", { path: "notes.md" }),
    call("project_grep", { query: "deux" }),
    call("project_glob", { pattern: "**/*.md" }),
    call("project_write_file", { path: "notes.md", content: "volé" }),
    { text: "Fini." },
  ]);
  await setup.sh(
    "mkdir -p docs && printf 'un\\ndeux\\n' > notes.md && touch docs/a.md",
  );
  const calls = await say("Lis les notes.");
  expect(script().prompts[0]).toContain("kumo-web (lecture seule, allumé)");
  expect(calls.map((row) => [row.toolName, row.status])).toEqual([
    ["project_read_file", "done"],
    ["project_grep", "done"],
    ["project_glob", "done"],
    ["project_write_file", "denied"],
  ]);
  expect(calls[0]?.output).toBe("un\ndeux\n");
  expect(calls[1]?.output).toBe("notes.md:2:1: deux");
  expect(calls[2]?.output).toBe("docs/a.md\nnotes.md");
  expect(await readFile(join(setup.dir, "notes.md"), "utf8")).toBe(
    "un\ndeux\n",
  );
});

test("an editor runs commands and edits files; each write is recorded with its lines", async () => {
  const { say, base } = await withAgent("edit", [
    call("project_bash", { command: "printf 'a\\nb\\na\\n' > x.txt" }),
    call("project_edit_file", { path: "x.txt", oldText: "a", newText: "z" }),
    call("project_edit_file", { path: "x.txt", oldText: "b", newText: "B" }),
    call("project_write_file", { path: "src/y.ts", content: "1\n2\n" }),
    { text: "Fini." },
  ]);
  const calls = await say("Corrige x.txt.");
  expect(calls.map((row) => row.status)).toEqual([
    "done",
    "error",
    "done",
    "done",
  ]);
  expect(calls[0]?.exitCode).toBe(0);
  expect(calls[1]?.output).toContain("2 fois");
  expect(await readFile(join(setup.dir, "x.txt"), "utf8")).toBe("a\nB\na\n");
  const edits = agentEditsSchema.parse(
    await (await setup.server.browser.get(`${base}/agent-edits`)).json(),
  ).edits;
  expect(
    edits.map(({ path, startLine, endLine }) => [path, startLine, endLine]),
  ).toEqual([
    ["x.txt", 2, 2],
    ["src/y.ts", 1, 2],
  ]);
});

test("an agent branches, pushes on the asking human's behalf, and never resets pushed commits", async () => {
  const bare = await mkdtemp(join(tmpdir(), "felis-bare-"));
  extra.push(bare);
  const { say } = await withAgent("edit", [
    call("git_branch", { branch: "feature", create: true }),
    call("project_bash", {
      command: "echo 2 > b.txt && git add b.txt && git commit -qm deux",
    }),
    call("git_reset", { target: "HEAD~1", mode: "soft" }),
    call("project_bash", { command: "git commit -qm deux" }),
    call("git_push", {}),
    call("git_reset", { target: "HEAD~1", mode: "mixed" }),
    { text: "Poussé." },
  ]);
  await sh(bare, "git init -q --bare");
  await setup.sh(
    `${initRepository} && echo 1 > a.txt && git add a.txt && git commit -qm un && git remote add origin ${bare} && git push -q origin main`,
  );
  const calls = await say("Pousse une branche feature.");
  expect(calls.map((row) => [row.toolName, row.status])).toEqual([
    ["git_branch", "done"],
    ["project_bash", "done"],
    ["git_reset", "done"],
    ["project_bash", "done"],
    ["git_push", "done"],
    ["git_reset", "error"],
  ]);
  expect(calls[5]?.output).toContain("déjà poussés");
  const remote = await sh(bare, "git log --format=%s feature");
  expect(remote.stdout).toBe("deux\nun\n");
  // A pre-approval is bound to the project's real remote, not an unrelated host.
  setup.access?.ask("local", {
    type: "git.credential.ask",
    askId: "ask-1",
    projectId: setup.project.id,
    protocol: "https",
    host: "github.com",
    command: "push",
  });
  expect(setup.access?.pending(setup.project.id)).toHaveLength(1);
});

const patch = (...lines: string[]) =>
  ["*** Begin Patch", ...lines, "*** End Patch"].join("\n");

test("a patch updates, adds, deletes and moves files, each write recorded", async () => {
  const { say, base } = await withAgent("edit", [
    call("project_apply_patch", {
      patch: patch(
        "*** Update File: a.txt",
        "@@",
        " un",
        "-deux",
        "+DEUX",
        " trois",
        "*** Add File: src/neuf.ts",
        "+export const neuf = 9;",
        "*** Delete File: vieux.txt",
        "*** Update File: b.txt",
        "*** Move to: docs/b.md",
        "@@ titre",
        "-x",
        "+y",
      ),
    }),
    { text: "Fini." },
  ]);
  await setup.sh(
    "printf 'un\\ndeux\\ntrois\\n' > a.txt && echo v > vieux.txt && printf 'titre\\nx\\n' > b.txt",
  );
  const [done] = await say("Applique.");
  expect(done?.status).toBe("done");
  expect(done?.output).toContain("R b.txt -> docs/b.md");
  const read = (path: string) => readFile(join(setup.dir, path), "utf8");
  expect(await read("a.txt")).toBe("un\nDEUX\ntrois\n");
  expect(await read("src/neuf.ts")).toBe("export const neuf = 9;\n");
  expect(await read("docs/b.md")).toBe("titre\ny\n");
  await expect(read("vieux.txt")).rejects.toThrow();
  await expect(read("b.txt")).rejects.toThrow();
  const edits = agentEditsSchema.parse(
    await (await setup.server.browser.get(`${base}/agent-edits`)).json(),
  ).edits;
  expect(edits.map(({ path, startLine }) => [path, startLine])).toEqual([
    ["a.txt", 2],
    ["src/neuf.ts", 1],
    // Moved: new at its path, all its lines are the agent's.
    ["docs/b.md", 1],
  ]);
});

test("a patch whose context is not found changes no file and says which part", async () => {
  const { say } = await withAgent("edit", [
    call("project_apply_patch", {
      patch: patch(
        "*** Add File: nouveau.txt",
        "+n",
        "*** Update File: a.txt",
        "@@",
        "-absent",
        "+rien",
      ),
    }),
    { text: "Raté." },
  ]);
  await setup.sh("echo un > a.txt");
  const [failed] = await say("Applique.");
  expect(failed?.status).toBe("error");
  expect(failed?.output).toContain("Dans a.txt");
  expect(failed?.output).toContain("absent");
  expect(await readFile(join(setup.dir, "a.txt"), "utf8")).toBe("un\n");
  await expect(readFile(join(setup.dir, "nouveau.txt"))).rejects.toThrow();
});

test("authorize() refuses a patch to a reader", async () => {
  const { say } = await withAgent("read", [
    call("project_apply_patch", {
      patch: patch("*** Add File: x.txt", "+volé"),
    }),
    { text: "Fini." },
  ]);
  const [refused] = await say("Écris.");
  expect(refused?.status).toBe("denied");
  await expect(readFile(join(setup.dir, "x.txt"))).rejects.toThrow();
});
