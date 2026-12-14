import { once } from "node:events";
import type { AddressInfo } from "node:net";
import Docker from "dockerode";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { type WebSocket, WebSocketServer } from "ws";
import { containerName } from "./names.ts";
import { openScreen } from "./screen.ts";

const enabled = process.env.FELIS_TEST_DOCKER === "1";
const image = process.env.FELIS_COMPUTER_IMAGE ?? "felis-computer";
const id = `screen-${process.pid}`;
const seat = { number: 1, name: "milo", inherits: false };
const docker = new Docker();

/** The server's end of one screen, and the bytes it got from the computer. */
async function joinScreen(wss: WebSocketServer, computerId: string) {
  const received: Buffer[] = [];
  const joined = new Promise<WebSocket>((resolve) =>
    wss.once("connection", (socket) => {
      socket.on("message", (data: Buffer) => received.push(data));
      resolve(socket);
    }),
  );
  await openScreen(docker, {
    spawnerUrl: `ws://127.0.0.1:${(wss.address() as AddressInfo).port}`,
    token: "test-token",
    computerId,
    seat,
    sessionId: "s1",
  });
  return { socket: await joined, bytes: () => Buffer.concat(received) };
}

async function relaysRunning(): Promise<number> {
  const top = await docker.getContainer(containerName(id)).top();
  return (top.Processes as string[][]).filter((row) =>
    row.some((cell) => cell.startsWith("node -e")),
  ).length;
}

describe.skipIf(!enabled)("computer screen, on a real Docker", () => {
  const wss = new WebSocketServer({ port: 0 });

  beforeAll(async () => {
    const container = await docker.createContainer({
      name: containerName(id),
      Image: image,
      HostConfig: { NetworkMode: "bridge" },
    });
    await container.start();
  }, 60_000);

  afterAll(async () => {
    for (const client of wss.clients) client.terminate();
    await new Promise<void>((resolve) => wss.close(() => resolve()));
    const container = docker.getContainer(containerName(id));
    await container.remove({ force: true, v: true });
  }, 30_000);

  test("answers the VNC handshake from outside the computers' network, then leaves nothing running", async () => {
    const { socket, bytes } = await joinScreen(wss, id);
    const greeting = "RFB 003.008\n";
    await vi.waitFor(() => expect(bytes().toString("latin1")).toBe(greeting));
    socket.send(Buffer.from(greeting));
    // One security type offered, "None": the input reached the VNC server.
    await vi.waitFor(() => expect([...bytes().subarray(12)]).toEqual([1, 1]));

    expect(await relaysRunning()).toBe(1);
    socket.close();
    const wait = { timeout: 10_000, interval: 250 };
    await vi.waitFor(async () => expect(await relaysRunning()).toBe(0), wait);
  }, 60_000);

  test("closes the screen when the computer stops", async () => {
    const { socket } = await joinScreen(wss, id);
    const closed = once(socket, "close");
    await docker.getContainer(containerName(id)).stop({ t: 5 });
    await closed;
  }, 30_000);

  test("says which computer is missing", async () => {
    await expect(joinScreen(wss, "missing")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
