import { createServer, type Socket } from "node:net";
import { afterEach, expect, test } from "vitest";
import { serverSocket } from "./server-socket.ts";

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function silentServer(onConnection: (socket: Socket) => void): Promise<number> {
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    onConnection(socket);
  });
  cleanups.push(
    () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  );
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(typeof address === "object" && address ? address.port : 0);
    }),
  );
}

test("a socket closed before opening rejects instead of hanging", async () => {
  const port = await silentServer((socket) => socket.destroy());
  await expect(
    serverSocket(`ws://127.0.0.1:${port}`, "token", "Terminal"),
  ).rejects.toMatchObject({ code: "DOCKER_FAILED" });
});

test("a handshake that never completes rejects at its timeout", async () => {
  const port = await silentServer(() => undefined);
  const started = Date.now();
  await expect(
    serverSocket(`ws://127.0.0.1:${port}`, "token", "Terminal", {
      handshakeTimeoutMs: 50,
    }),
  ).rejects.toMatchObject({ code: "DOCKER_FAILED" });
  expect(Date.now() - started).toBeLessThan(2_000);
});
