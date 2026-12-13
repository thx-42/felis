import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { DockerOptions } from "dockerode";
import { z } from "zod";

const defaultSocket = "/var/run/docker.sock";
const unixPrefix = "unix://";

const configSchema = z.object({ currentContext: z.string().optional() });
const contextSchema = z.object({
  Endpoints: z.object({ docker: z.object({ Host: z.string() }) }),
});

function readJson<T>(path: string, schema: z.ZodType<T>): T | undefined {
  if (!existsSync(path)) return undefined;
  const parsed = schema.safeParse(JSON.parse(readFileSync(path, "utf8")));
  return parsed.success ? parsed.data : undefined;
}

/**
 * Where to reach Docker. dockerode only knows DOCKER_HOST and the default
 * socket, but Docker Desktop on a Mac keeps its socket in the home folder and
 * announces it through the current Docker context: follow it, like the docker CLI.
 */
export function dockerOptions(
  env: NodeJS.ProcessEnv,
  home: string,
  hasDefaultSocket: boolean = existsSync(defaultSocket),
): DockerOptions {
  if (env.DOCKER_HOST !== undefined || hasDefaultSocket) return {};
  const dockerDir = join(home, ".docker");
  const name =
    env.DOCKER_CONTEXT ??
    readJson(join(dockerDir, "config.json"), configSchema)?.currentContext;
  if (name === undefined || name === "default") return {};
  const digest = createHash("sha256").update(name).digest("hex");
  const host = readJson(
    join(dockerDir, "contexts", "meta", digest, "meta.json"),
    contextSchema,
  )?.Endpoints.docker.Host;
  return host?.startsWith(unixPrefix)
    ? { socketPath: host.slice(unixPrefix.length) }
    : {};
}
