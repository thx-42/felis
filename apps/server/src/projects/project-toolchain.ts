import type { Logger } from "pino";
import type { SpawnerLink } from "../computers/link.ts";
import { shellQuote } from "./project-clone.ts";
import { noteSetup, setupKey } from "./project-setup.ts";

type Link = Pick<SpawnerLink, "request">;

const LAUNCH_TIMEOUT_MS = 10_000;

/**
 * What the project's language needs (D-173): the tools its mise file names,
 * else the ones its files suggest (Rust, Go), installed for the project's
 * user, never written into the repository; then its packages when it has a
 * `package.json`, no `node_modules` and no lockfile of another manager than
 * npm (D-223). It runs in the background: the project is usable at once, the
 * terminal finds each tool once installed. What it did is in
 * ~/.local/share/felis/toolchain-<id>.log, where it stands in setup-<id>.status
 * (read by `readSetup`), which a failure of the starter is never overwritten in.
 */
function bodyOf(key: string): string {
  return `
status="$HOME/.local/share/felis/setup-${key}.status"
keep=""
[ "$(head -n 1 "$status" 2>/dev/null)" = failed ] && keep=1
put() { [ -n "$keep" ] || printf '%s\\n' "$1" > "$status"; }
if [ -f mise.toml ] || [ -f .mise.toml ] || [ -f .tool-versions ]; then
  mise install
else
  tools=""
  [ -f Cargo.toml ] && tools="$tools rust@stable"
  [ -f go.mod ] && tools="$tools go@latest"
  [ -z "$tools" ] || mise use --global $tools
fi
if [ -f package.json ] && [ ! -d node_modules ] \\
  && [ ! -f pnpm-lock.yaml ] && [ ! -f yarn.lock ] && [ ! -f bun.lock ] && [ ! -f bun.lockb ]; then
  put dependencies
  if npm install --no-audit --no-fund; then
    put done
  elif [ -z "$keep" ]; then
    { echo failed; tail -c 1500 "$HOME/.local/share/felis/toolchain-${key}.log"; } > "$status"
  fi
else
  put done
fi
`;
}

function scriptOf(key: string): string {
  return `
dir="$HOME/.local/share/felis"
mkdir -p "$dir"
printf %s ${shellQuote(bodyOf(key))} > "$dir/setup-${key}.sh"
# setsid is missing on macOS (device machines): nohup detaches there.
if command -v setsid >/dev/null 2>&1; then detach=setsid; else detach=nohup; fi
$detach bash "$dir/setup-${key}.sh" </dev/null >"$dir/toolchain-${key}.log" 2>&1 &
`;
}

/** Starts installing the project's tools and packages; a refused launch is logged, never fatal. */
export async function installToolchain(
  link: Link,
  projectId: string,
  logger?: Logger,
): Promise<void> {
  const advice =
    "Project tools not installed: the terminal can still run mise install";
  try {
    const launched = await link.request({
      type: "project.exec",
      projectId,
      command: scriptOf(setupKey(projectId)),
      timeoutMs: LAUNCH_TIMEOUT_MS,
    });
    if (launched.exitCode !== 0) {
      logger?.warn({ projectId, stderr: launched.stderr.slice(-300) }, advice);
      await noteSetup(link, projectId, "failed", launched.stderr, logger);
    }
  } catch (error) {
    // The project is on and usable: its start does not fail for its tools.
    logger?.warn({ err: error, projectId }, advice);
    await noteSetup(
      link,
      projectId,
      "failed",
      error instanceof Error ? error.message : String(error),
      logger,
    );
  }
}
