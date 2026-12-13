import { EDITOR_PORT, type Locale } from "@felis/shared";
import type Docker from "dockerode";
import { DriverError } from "./docker-runtime.ts";
import { execInProject } from "./project-files.ts";

/** code-server's first start installs the language pack: a minute at most. */
const START_TIMEOUT_MS = 120_000;

/** VS Code as people know it, with nothing sent to anyone (D-171). */
const settings = JSON.stringify({
  "workbench.colorTheme": "Default Dark Modern",
  "telemetry.telemetryLevel": "off",
  "update.mode": "none",
  "workbench.startupEditor": "none",
  "security.workspace.trust.enabled": false,
});

/**
 * Starts code-server once, on the project's loopback, and waits until it
 * answers. Settings are written only when absent: what the person changes
 * stays. The locale comes from a fixed list, never from free text.
 */
function startScript(locale: Locale): string {
  const pack = `MS-CEINTL.vscode-language-pack-${locale}`;
  return `
set -u
url=http://127.0.0.1:${EDITOR_PORT}/healthz
curl -sf "$url" >/dev/null && exit 0
data="$HOME/.local/share/code-server"
mkdir -p "$data/User"
[ -f "$data/User/settings.json" ] || printf '%s' '${settings}' > "$data/User/settings.json"
if [ "${locale}" != en ] && ! code-server --list-extensions 2>/dev/null | grep -qi '^${pack}$'; then
  code-server --install-extension '${pack}' >/dev/null 2>&1 || echo "language pack not installed" >&2
fi
setsid code-server --bind-addr 127.0.0.1:${EDITOR_PORT} --auth none \\
  --disable-telemetry --disable-update-check --disable-workspace-trust \\
  --locale ${locale} /workspace </dev/null >"$data/felis.log" 2>&1 &
for i in $(seq 150); do curl -sf "$url" >/dev/null && exit 0; sleep 0.2; done
tail -n 20 "$data/felis.log" >&2
exit 1
`;
}

export async function startEditor(
  docker: Docker,
  input: { projectId: string; locale: Locale },
): Promise<{
  port?: number;
  root?: string;
  installing?: { done: number; total: number };
}> {
  const outcome = await execInProject(docker, {
    projectId: input.projectId,
    command: startScript(input.locale),
    timeoutMs: START_TIMEOUT_MS,
  });
  if (outcome.exitCode !== 0) {
    throw new DriverError(
      "DOCKER_FAILED",
      `The editor did not start: ${outcome.stderr.slice(-1000)} Give the project more memory (code-server needs about 300 MB), then try again.`,
    );
  }
  return {};
}
