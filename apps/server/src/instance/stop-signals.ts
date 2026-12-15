import type { Logger } from "pino";

type Stop = () => Promise<void> | void;

export type StopOptions = {
  timeoutMs?: number | undefined;
  exit?: ((code: number) => void) | undefined;
  logger?: Pick<Logger, "warn"> | undefined;
};

/**
 * Closes what the server owns and leaves once it is asked to: Docker gives the
 * first process of a container no default answer, so a bounded shutdown runs
 * before exiting instead of being cut while the database still writes.
 */
export function stopOnSignals(
  shutdown: Stop,
  options: StopOptions = {},
): () => void {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const exit = options.exit ?? ((code: number) => process.exit(code));
  let stopping = false;
  const finish = () => {
    if (stopping) return;
    stopping = true;
    const timeout = new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      timer.unref();
    });
    void Promise.race([Promise.resolve().then(shutdown), timeout])
      .catch((error: unknown) => {
        options.logger?.warn({ err: error }, "Shutdown failed");
      })
      .finally(() => exit(0));
  };
  const signals = ["SIGTERM", "SIGINT"] as const;
  for (const signal of signals) process.once(signal, finish);
  return () => {
    for (const signal of signals) process.off(signal, finish);
  };
}

type ClosableServer = {
  close(callback: (error?: Error) => void): void;
  closeIdleConnections?: (() => void) | undefined;
};

export type ServerShutdown = {
  server: ClosableServer;
  stops: Stop[];
  close: () => void;
  logger?: Pick<Logger, "warn"> | undefined;
};

/** Closes the HTTP server, stops its services, then closes the database. */
export function serverShutdown(input: ServerShutdown): () => Promise<void> {
  return async () => {
    const closed = new Promise<void>((resolve) => {
      input.server.close(() => resolve());
      input.server.closeIdleConnections?.();
    });
    try {
      for (const stop of input.stops) {
        try {
          await stop();
        } catch (error) {
          input.logger?.warn({ err: error }, "Shutdown step failed");
        }
      }
      await closed;
    } finally {
      input.close();
    }
  };
}
