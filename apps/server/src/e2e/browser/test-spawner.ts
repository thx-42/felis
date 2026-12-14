import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type SpawnerMessage,
  type SpawnerRequest,
  spawnerRequestSchema,
} from "@felis/shared";
import WebSocket from "ws";
import { folderLink } from "../../api/project-git-testing.ts";

export type TestSpawner = {
  /** The project's /workspace: real files, real Git, no container. */
  dir: string;
  close(): Promise<void>;
};

type Link = ReturnType<typeof folderLink>;

/** The agents' computers: only whether they run, nothing is started. */
function computerAnswer({ type }: SpawnerRequest): object | undefined {
  if (type === "computer.start") return { state: "running" };
  if (type === "computer.stop") return { state: "stopped" };
  if (type === "computer.remove") return { state: "absent" };
  if (type === "computer.usage") return { seats: [] };
  if (type === "computer.sleep") return {};
  return undefined;
}

async function answer(
  link: Link,
  request: SpawnerRequest,
): Promise<SpawnerMessage> {
  try {
    const result = computerAnswer(request) ?? (await link.request(request));
    return { id: request.id, ok: true, result };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { id: request.id, ok: false, error: { code: "NOT_FOUND", message } };
  }
}

/**
 * A spawner for the browser journey, without Docker: it joins the server as
 * the real one does (token, socket, hello) and runs each project command with
 * `sh` in a temporary folder, as the API tests do (project-git-testing.ts).
 * Terminals and the project's browser need a container: they are not played.
 */
export async function startTestSpawner(input: {
  url: string;
  tokenFile: string;
}): Promise<TestSpawner> {
  const dir = await mkdtemp(join(tmpdir(), "felis-spawner-"));
  const link = folderLink(dir);
  const token = (await readFile(input.tokenFile, "utf8")).trim();
  const socket = new WebSocket(input.url, {
    headers: { authorization: `Bearer ${token}` },
  });
  await once(socket, "open");
  socket.send(JSON.stringify({ type: "hello", version: 1, computers: [] }));
  socket.on("message", (data: WebSocket.RawData) => {
    const request = spawnerRequestSchema.parse(JSON.parse(data.toString()));
    void answer(link, request).then((reply) =>
      socket.send(JSON.stringify(reply)),
    );
  });
  return {
    dir,
    async close() {
      socket.close();
      await rm(dir, { recursive: true, force: true });
    },
  };
}
