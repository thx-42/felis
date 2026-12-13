import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type UpdateOutcome, versionSchema } from "@felis/shared";
import { z } from "zod";
import { replaceScript } from "./replace-script.ts";

/** How long the new version has to say it works, in seconds. */
const patience = 180;

const replacementSchema = z.object({
  version: versionSchema,
  from: versionSchema,
  /** The installed bundle, and the checked one that takes its place. */
  app: z.string().endsWith(".app"),
  next: z.string().endsWith(".app"),
  /** This Mac's own instance: copied first, given back if the version fails. */
  data: z.string(),
  reopen: z.enum(["yes", "hidden", "no"]),
});
export type Replacement = z.infer<typeof replacementSchema>;
type Phase = "restart" | "quit" | "watch";

const filesIn = (work: string) => ({
  script: join(work, "replace.sh"),
  replacement: join(work, "replacement.json"),
  pid: join(work, "pid"),
  started: join(work, "started"),
});

/** Runs the script on its own: it outlives the app it replaces. */
async function launch(
  work: string,
  phase: Phase,
  replacement: Replacement,
  seconds = patience,
): Promise<void> {
  const { script } = filesIn(work);
  await writeFile(script, replaceScript);
  const child = spawn("/bin/sh", [script, phase], {
    detached: true,
    stdio: "ignore",
    env: {
      PATH: process.env.PATH ?? "/usr/bin:/bin",
      HOME: process.env.HOME ?? "",
      WORK: work,
      APP: replacement.app,
      NEXT: replacement.next,
      DATA: replacement.data,
      VERSION: replacement.version,
      FROM: replacement.from,
      REOPEN: replacement.reopen,
      OLD_PID: String(process.pid),
      PATIENCE: String(seconds),
    },
  });
  child.unref();
}

/** Starts the replacement; it waits for this process to end. */
export async function replaceApp(
  work: string,
  replacement: Replacement,
  seconds?: number,
): Promise<void> {
  await mkdir(work, { recursive: true });
  const { replacement: file } = filesIn(work);
  await writeFile(file, JSON.stringify(replacement));
  const phase = replacement.reopen === "no" ? "quit" : "restart";
  await launch(work, phase, replacement, seconds);
}

async function readReplacement(work: string): Promise<Replacement | undefined> {
  const { replacement } = filesIn(work);
  if (!existsSync(replacement)) return undefined;
  return replacementSchema.parse(
    JSON.parse(await readFile(replacement, "utf8")),
  );
}

/**
 * The first start of a version: says it is there, and returns what to call once
 * it works. Undefined when nothing was replaced.
 */
export async function firstStart(
  work: string,
  current: string,
): Promise<(() => Promise<void>) | undefined> {
  const replacement = await readReplacement(work);
  if (replacement === undefined) return undefined;
  const files = filesIn(work);
  if (replacement.version !== current) {
    // It was given up, or undone: this is the version from before.
    await rm(files.replacement, { force: true });
    return undefined;
  }
  await writeFile(files.pid, String(process.pid));
  // Put in place while quitting: nobody was left to watch over it.
  if (replacement.reopen === "no") await launch(work, "watch", replacement);
  return async () => {
    if (existsSync(replacement.data)) {
      const outcome: UpdateOutcome = {
        version: current,
        from: replacement.from,
        at: new Date().toISOString(),
        ok: true,
        noSpace: false,
      };
      await writeFile(
        join(replacement.data, "update-outcome.json"),
        JSON.stringify(outcome),
      );
    }
    await writeFile(files.started, "");
  };
}
