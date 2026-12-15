import { PassThrough } from "node:stream";
import pino from "pino";
import { expect, test } from "vitest";
import { z } from "zod";
import { createRpcConnection, type RpcHandlers } from "./rpc.ts";

const silent = pino({ level: "silent" });

/** A connection whose other end (Codex) is played by the test. */
function connect(
  handlers: Partial<RpcHandlers> = {},
  onStuck: () => void = () => undefined,
) {
  const fromCodex = new PassThrough();
  const toCodex = new PassThrough();
  const sent: unknown[] = [];
  toCodex.on("data", (chunk: Buffer) => {
    for (const line of chunk.toString().split("\n").filter(Boolean)) {
      sent.push(JSON.parse(line));
    }
  });
  const rpc = createRpcConnection(
    fromCodex,
    toCodex,
    {
      onRequest: handlers.onRequest ?? (async () => null),
      onNotification: handlers.onNotification ?? (() => undefined),
    },
    silent,
    { onStuck },
  );
  const say = (message: unknown) =>
    fromCodex.write(`${JSON.stringify(message)}\n`);
  return { rpc, say, sent };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test("matches answers to requests by id, in any order", async () => {
  const { rpc, say, sent } = connect();
  const first = rpc.request("a", {}, z.object({ n: z.number() }));
  const second = rpc.request("b", {}, z.object({ n: z.number() }));
  await settle();
  expect(sent).toEqual([
    { id: 1, method: "a", params: {} },
    { id: 2, method: "b", params: {} },
  ]);
  say({ id: 2, result: { n: 2 } });
  say({ id: 1, result: { n: 1 } });
  expect(await first).toEqual({ n: 1 });
  expect(await second).toEqual({ n: 2 });
});

test("rejects an error answer and an unexpected result", async () => {
  const { rpc, say } = connect();
  const refused = rpc.request("thread/start", {}, z.object({}));
  const odd = rpc.request("account/read", {}, z.object({ ok: z.boolean() }));
  say({ id: 1, error: { code: -1, message: "nope" } });
  say({ id: 2, result: { ok: "yes" } });
  await expect(refused).rejects.toMatchObject({ code: "CODEX_RPC_ERROR" });
  await expect(odd).rejects.toMatchObject({ code: "CODEX_PROTOCOL" });
});

test("answers Codex requests, with an error when the handler throws", async () => {
  const { say, sent } = connect({
    onRequest: async (method, params) => {
      if (method === "item/tool/call") return { echo: params };
      throw new Error("refusé");
    },
  });
  say({ id: 7, method: "item/tool/call", params: { x: 1 } });
  say({ id: 8, method: "other", params: {} });
  await settle();
  await settle();
  expect(sent).toContainEqual({ id: 7, result: { echo: { x: 1 } } });
  expect(sent).toContainEqual({
    id: 8,
    error: { code: -32000, message: "refusé" },
  });
});

test("skips an invalid line, then handles the next one", async () => {
  const seen: string[] = [];
  const { say } = connect({ onNotification: (method) => seen.push(method) });
  say("not json at all");
  say({ method: "turn/completed", params: {} });
  await settle();
  expect(seen).toEqual(["turn/completed"]);
});

test("close rejects the requests still waiting", async () => {
  const { rpc } = connect();
  const waiting = rpc.request("a", {}, z.unknown());
  rpc.close();
  await expect(waiting).rejects.toMatchObject({ code: "CODEX_CLOSED" });
});

test("a request times out or aborts promptly", async () => {
  let stuck = 0;
  const { rpc, say, sent } = connect({}, () => stuck++);
  await expect(
    rpc.request("slow", {}, z.unknown(), { timeoutMs: 10 }),
  ).rejects.toMatchObject({ code: "CODEX_TIMEOUT" });
  const controller = new AbortController();
  const waiting = rpc.request("slow", {}, z.unknown(), {
    signal: controller.signal,
  });
  controller.abort();
  await expect(waiting).rejects.toMatchObject({ code: "CODEX_ABORTED" });
  await expect(
    rpc.request("slow", {}, z.unknown(), { signal: AbortSignal.abort() }),
  ).rejects.toMatchObject({ code: "CODEX_ABORTED" });
  // Only the timeout says the app-server is stuck; a stop does not.
  expect(stuck).toBe(1);
  expect(sent).toHaveLength(2);
  const fresh = rpc.request("fresh", {}, z.object({ ok: z.boolean() }));
  say({ id: 3, result: { ok: true } });
  await expect(fresh).resolves.toEqual({ ok: true });
});
