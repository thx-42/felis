import { setImmediate as turn } from "node:timers/promises";
import { expect, test } from "vitest";
import { AppError } from "../errors.ts";
import { runCodexTurn } from "./codex-turn.ts";

/** Left unheard, a refused promise stops the whole server. */
test("a turn stopped before Codex confirms it, then Codex closing, harms nothing", async () => {
  const unheard: unknown[] = [];
  const note = (error: unknown) => unheard.push(error);
  process.on("unhandledRejection", note);
  const closed = Promise.withResolvers<void>();
  const hooks = {
    signal: new AbortController().signal,
    writer: { push: () => undefined, flush: () => undefined },
    nextMessage: () => undefined,
    run: () => Promise.reject(new Error("no tool here")),
  } as unknown as Parameters<typeof runCodexTurn>[0];
  const link = {
    closed: closed.promise,
    listen: () => () => undefined,
    rpc: { request: () => Promise.reject(new Error("aborted")) },
  } as unknown as Parameters<typeof runCodexTurn>[1];
  try {
    await expect(
      runCodexTurn(
        hooks,
        link,
        { threadId: "t", text: "hello", effort: undefined },
        () => new AppError("CODEX_STOPPED", "runs:errors.codexStopped"),
      ),
    ).rejects.toThrow("aborted");
    closed.resolve();
    await turn();
    await turn();
  } finally {
    process.off("unhandledRejection", note);
  }
  expect(unheard).toEqual([]);
});
