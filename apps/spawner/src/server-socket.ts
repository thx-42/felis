import WebSocket from "ws";
import { DriverError } from "./docker-runtime.ts";

const defaultHandshakeTimeoutMs = 15_000;

/** The server's side of one live session, opened with the spawner's token. */
export function serverSocket(
  url: string,
  token: string,
  kind: string,
  options: { handshakeTimeoutMs?: number } = {},
): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, {
      headers: { authorization: `Bearer ${token}` },
      handshakeTimeout: options.handshakeTimeoutMs ?? defaultHandshakeTimeoutMs,
    });
    let settled = false;
    const finish = (error?: DriverError) => {
      if (settled) return;
      settled = true;
      socket.off("open", opened);
      socket.off("error", failed);
      socket.off("close", closed);
      if (error !== undefined) {
        if (
          socket.readyState !== WebSocket.CLOSED &&
          socket.readyState !== WebSocket.CLOSING
        ) {
          socket.terminate();
        }
        reject(error);
        return;
      }
      resolve(socket);
    };
    const opened = () => finish();
    const failed = (error: Error) =>
      finish(
        new DriverError(
          "DOCKER_FAILED",
          `${kind} session refused: ${error.message}`,
        ),
      );
    const closed = (code: number) =>
      finish(
        new DriverError(
          "DOCKER_FAILED",
          `${kind} session closed before opening (code ${code})`,
        ),
      );
    socket.once("open", opened);
    socket.once("error", failed);
    socket.once("close", closed);
  });
}
