import { Duplex } from "node:stream";
import type { IPty } from "@lydell/node-pty";
import { DriverError } from "./docker-runtime.ts";
import type { Launch } from "./folder-projects.ts";
import { relayTty } from "./process.ts";
import { serverSocket } from "./server-socket.ts";

export type FolderTerminalInput = {
  spawnerUrl: string;
  token: string;
  projectId: string;
  sessionId: string;
  cols: number;
  rows: number;
};

/** The live pseudo-terminal of each session, so a resize request finds it. */
const terminals = new Map<string, IPty>();

/** A pseudo-terminal as a duplex stream: written bytes are its input. */
function streamOf(pty: IPty): Duplex {
  const stream = new Duplex({
    read() {},
    write(chunk: Buffer, _encoding, done) {
      pty.write(chunk.toString("utf8"));
      done();
    },
    final(done) {
      pty.kill();
      done();
    },
    destroy(error, done) {
      pty.kill();
      done(error);
    },
  });
  pty.onData((data) => stream.push(Buffer.from(data, "utf8")));
  pty.onExit(() => stream.push(null));
  return stream;
}

function shellOf(env: NodeJS.ProcessEnv): string {
  return env.SHELL ?? "bash";
}

/**
 * Opens an interactive shell in the project's folder, as the person running
 * felis-node, and joins it to the socket the server waits for (D-174).
 */
export async function openFolderTerminal(
  launch: Launch,
  input: FolderTerminalInput,
): Promise<void> {
  let pty: IPty;
  try {
    // Native and only needed here: not in the bundle, loaded when first used.
    const { spawn } = await import("@lydell/node-pty");
    pty = spawn(shellOf(launch.env), ["-l"], {
      name: "xterm-256color",
      cols: input.cols,
      rows: input.rows,
      cwd: launch.folder,
      env: { ...launch.env, TERM: "xterm-256color" },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new DriverError(
      "DOCKER_FAILED",
      `Folder mode could not open a terminal: ${detail}. Check that your shell exists.`,
    );
  }
  const stream = streamOf(pty);
  const url = `${input.spawnerUrl}/process/${encodeURIComponent(input.sessionId)}`;
  let socket: Awaited<ReturnType<typeof serverSocket>>;
  try {
    socket = await serverSocket(url, input.token, "Terminal");
  } catch (error) {
    stream.destroy();
    throw error;
  }
  terminals.set(input.sessionId, pty);
  pty.onExit(() => {
    if (terminals.get(input.sessionId) === pty) {
      terminals.delete(input.sessionId);
    }
  });
  relayTty(stream, socket);
}

/** Kills every open fake terminal, on shutdown. */
export function closeFolderTerminals(): void {
  const open = [...terminals.values()];
  terminals.clear();
  for (const pty of open) pty.kill();
}

/** Changes the size of an open terminal; an unknown session says what to do. */
export async function resizeFolderTerminal(
  sessionId: string,
  cols: number,
  rows: number,
): Promise<void> {
  const pty = terminals.get(sessionId);
  if (!pty) {
    throw new DriverError(
      "NOT_FOUND",
      `Terminal session "${sessionId}" is not open: open a terminal before resizing it.`,
    );
  }
  pty.resize(cols, rows);
}
