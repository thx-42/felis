import { connect, type Socket } from "node:net";
import { DriverError } from "./docker-runtime.ts";
import { editorSocket } from "./folder-editor.ts";
import { relayBytes } from "./process.ts";
import { serverSocket } from "./server-socket.ts";

export type FolderTunnelInput = {
  spawnerUrl: string;
  token: string;
  projectId: string;
  port: number;
  sessionId: string;
};

function connected(port: number): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const path = editorSocket(port);
    const socket = connect(path ? { path } : { host: "127.0.0.1", port });
    socket.once("connect", () => resolve(socket));
    socket.once("error", (error) =>
      reject(
        new DriverError(
          "NOT_FOUND",
          `Nothing listens on port ${port} of this computer: ${error.message}. Start the project's server, then reload the preview.`,
        ),
      ),
    );
  });
}

/**
 * One TCP connection to `127.0.0.1:<port>` on this computer (D-170, D-174):
 * in folder mode the project's servers listen right here, so no relay process
 * is needed. Its bytes are joined to the server's relay for this session.
 */
export async function openFolderTunnel(
  input: FolderTunnelInput,
): Promise<void> {
  const stream = await connected(input.port);
  const url = `${input.spawnerUrl}/screen/${encodeURIComponent(input.sessionId)}`;
  let socket: Awaited<ReturnType<typeof serverSocket>>;
  try {
    socket = await serverSocket(url, input.token, "Preview");
  } catch (error) {
    stream.destroy();
    throw error;
  }
  relayBytes(stream, socket, (source, stdout) => {
    source.on("data", (chunk: Buffer) => stdout.write(chunk));
  });
}
