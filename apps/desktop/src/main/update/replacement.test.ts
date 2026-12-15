import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { updateOutcomeSchema } from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { replaceScript } from "./replace-script.ts";
import { firstStart } from "./replacement.ts";

const run = promisify(execFile);
let dir: string;
const at = (...path: string[]) => join(dir, ...path);
const read = (...path: string[]) => readFile(at(...path), "utf8");

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-replace-"));
  for (const [app, version] of [
    ["felis.app", "1.3.0"],
    ["new.app", "1.4.0"],
  ] as const) {
    await mkdir(at(app), { recursive: true });
    await writeFile(at(app, "version"), version);
  }
  await mkdir(at("data"));
  await writeFile(at("data", "felis.db"), "from 1.3.0");
  await mkdir(at("work"));
  await mkdir(at("bin"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** Runs the script; `open` starts that shell code instead of the real app. */
async function replace(phase: string, onOpen: string, reopen = "yes") {
  await writeFile(at("replace.sh"), replaceScript);
  await writeFile(
    at("bin", "open"),
    `#!/bin/sh\necho x >> "$WORK/opened"\n${onOpen}\n`,
  );
  await chmod(at("bin", "open"), 0o755);
  await run("/bin/sh", [at("replace.sh"), phase], {
    env: {
      PATH: `${at("bin")}:/usr/bin:/bin`,
      WORK: at("work"),
      APP: at("felis.app"),
      NEXT: at("new.app"),
      DATA: at("data"),
      VERSION: "1.4.0",
      FROM: "1.3.0",
      REOPEN: reopen,
      // Already gone: no process has this number.
      OLD_PID: "999999",
      PATIENCE: "2",
      TICK: "0.05",
    },
  });
}

test("the new version takes the place of the old one once it works", async () => {
  await replace("restart", 'touch "$WORK/started"');
  expect(await read("felis.app", "version")).toBe("1.4.0");
  expect(await read("data", "felis.db")).toBe("from 1.3.0");
  expect(existsSync(at(".felis-previous.app"))).toBe(false);
  expect(existsSync(at("data.before-update"))).toBe(false);
});

test("a version that never works gives back the old one and its data", async () => {
  const breaks = 'echo broken > "$DATA/felis.db"';
  await replace("restart", `grep -q 1.4.0 "$APP/version" && ${breaks}`);
  expect(await read("felis.app", "version")).toBe("1.3.0");
  expect(await read("data", "felis.db")).toBe("from 1.3.0");
  const outcome = updateOutcomeSchema.parse(
    JSON.parse(await read("data", "update-outcome.json")),
  );
  expect(outcome).toMatchObject({ version: "1.4.0", from: "1.3.0", ok: false });
  // The new one, then the old one again.
  expect(await read("work", "opened")).toBe("x\nx\n");
});

test("put in place while quitting, it is confirmed at its first start", async () => {
  await replace("quit", "", "no");
  expect(existsSync(at("work", "opened"))).toBe(false);
  expect(await read("felis.app", "version")).toBe("1.4.0");
  expect(existsSync(at(".felis-previous.app"))).toBe(true);

  const replacement = {
    version: "1.4.0",
    from: "1.3.0",
    app: at("felis.app"),
    next: at("new.app"),
    data: at("data"),
    reopen: "yes",
  };
  const file = at("work", "replacement.json");
  await writeFile(file, JSON.stringify(replacement));
  // The version from before has nothing to confirm.
  expect(await firstStart(at("work"), "1.3.0")).toBeUndefined();
  await writeFile(file, JSON.stringify(replacement));
  const works = await firstStart(at("work"), "1.4.0");
  await works?.();
  await replace("watch", "");
  expect(await read("data", "update-outcome.json")).toContain('"ok":true');
  expect(existsSync(at(".felis-previous.app"))).toBe(false);
  expect(existsSync(file)).toBe(false);
});
