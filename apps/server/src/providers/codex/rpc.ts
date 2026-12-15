import { createInterface, type Interface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import type { Logger } from "pino";
import { z } from "zod";
import { AppError } from "../../errors.ts";

export type RpcHandlers = {
  /** A request sent by Codex; the returned value is the result. Throwing answers with an error. */
  onRequest: (method: string, params: unknown) => Promise<unknown>;
  onNotification: (method: string, params: unknown) => void;
};

export type RpcRequestOptions = {
  /** Milliseconds before this request fails; the connection's default otherwise. */
  timeoutMs?: number | undefined;
  signal?: AbortSignal | undefined;
};

export type RpcConnectionOptions = {
  defaultTimeoutMs?: number | undefined;
  /** Called when a request timed out or was aborted: the app-server may be stuck. */
  onStuck?: (() => void) | undefined;
};

export type RpcConnection = {
  request<T>(
    method: string,
    params: unknown,
    schema: z.ZodType<T>,
    options?: RpcRequestOptions,
  ): Promise<T>;
  notify(method: string, params: unknown): void;
  /** Rejects every pending request with CODEX_CLOSED. */
  close(): void;
};

const defaultRequestTimeoutMs = 30_000;

const requestIdSchema = z.union([z.number(), z.string()]);

const envelopeSchema = z.object({
  id: requestIdSchema.optional(),
  method: z.string().optional(),
  params: z.unknown().optional(),
  result: z.unknown().optional(),
  error: z.object({ code: z.number(), message: z.string() }).optional(),
});

type Envelope = z.infer<typeof envelopeSchema>;

type PendingRequest = {
  method: string;
  resolve: (value: unknown) => void;
  reject: (cause: unknown) => void;
};

const invalidLineLimit = 200;

class RpcConnectionImpl implements RpcConnection {
  readonly #handlers: RpcHandlers;
  readonly #logger: Logger;
  readonly #output: Writable;
  readonly #lines: Interface;
  readonly #pending = new Map<string, PendingRequest>();
  readonly #defaultTimeoutMs: number;
  readonly #onStuck: (() => void) | undefined;
  #nextId = 1;
  #closed = false;

  constructor(
    input: Readable,
    output: Writable,
    handlers: RpcHandlers,
    logger: Logger,
    options: RpcConnectionOptions = {},
  ) {
    this.#handlers = handlers;
    this.#logger = logger;
    this.#output = output;
    this.#defaultTimeoutMs =
      options.defaultTimeoutMs ?? defaultRequestTimeoutMs;
    this.#onStuck = options.onStuck;
    this.#lines = createInterface({ input, crlfDelay: Infinity });
    this.#lines.on("line", (line) => this.#handleLine(line));
    input.on("error", (cause) => this.#fail(cause));
    output.on("error", (cause) => this.#fail(cause));
  }

  async request<T>(
    method: string,
    params: unknown,
    schema: z.ZodType<T>,
    options: RpcRequestOptions = {},
  ): Promise<T> {
    if (this.#closed) throw closedError();
    const { signal } = options;
    if (signal?.aborted) throw abortedError();
    const timeoutMs = options.timeoutMs ?? this.#defaultTimeoutMs;
    const id = this.#nextId++;
    const key = String(id);
    let timer: NodeJS.Timeout | undefined;
    let onAbort: (() => void) | undefined;
    let settled = false;
    const promise = new Promise<T>((resolve, reject) => {
      // The caller is answered once; the request stays watched until Codex
      // answers it or its time runs out.
      const settle = (outcome: () => void) => {
        if (signal && onAbort) signal.removeEventListener("abort", onAbort);
        if (settled) return;
        settled = true;
        outcome();
      };
      const answered = (outcome: () => void) => {
        clearTimeout(timer);
        settle(outcome);
      };
      this.#pending.set(key, {
        method,
        resolve: (value) =>
          answered(() => {
            const parsed = schema.safeParse(value);
            if (parsed.success) resolve(parsed.data);
            else reject(protocolError(method, parsed.error));
          }),
        reject: (cause) => answered(() => reject(cause)),
      });
      timer = setTimeout(() => {
        if (!this.#pending.delete(key)) return;
        settle(() => reject(timeoutError()));
        this.#onStuck?.();
      }, timeoutMs);
      if (signal) {
        // A stop answers the caller now; only a request Codex never answers
        // says the app-server is stuck, so one stop never cuts the others.
        onAbort = () => settle(() => reject(abortedError()));
        signal.addEventListener("abort", onAbort, { once: true });
      }
    });
    try {
      this.#send({ id, method, params });
    } catch (cause) {
      this.#pending.delete(key);
      clearTimeout(timer);
      if (signal && onAbort) signal.removeEventListener("abort", onAbort);
      throw cause;
    }
    return promise;
  }

  notify(method: string, params: unknown): void {
    this.#send({ method, params });
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    this.#lines.close();
    const pending = [...this.#pending.values()];
    this.#pending.clear();
    for (const request of pending) request.reject(closedError());
  }

  #handleLine(line: string): void {
    if (this.#closed) return;
    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch {
      this.#warnInvalid(line);
      return;
    }
    const parsed = envelopeSchema.safeParse(raw);
    if (!parsed.success) {
      this.#warnInvalid(line);
      return;
    }
    this.#dispatch(parsed.data, line);
  }

  #dispatch(message: Envelope, line: string): void {
    if (message.id !== undefined) {
      if (message.method !== undefined) {
        this.#handleRequest(message.id, message.method, message.params);
      } else {
        this.#handleResponse(message);
      }
      return;
    }
    if (message.method !== undefined) {
      this.#handleNotification(message.method, message.params);
      return;
    }
    this.#warnInvalid(line);
  }

  #handleRequest(id: number | string, method: string, params: unknown): void {
    void this.#answerRequest(id, method, params).catch((cause: unknown) => {
      this.#logger.warn({ err: cause, method }, "Codex request reply not sent");
    });
  }

  async #answerRequest(
    id: number | string,
    method: string,
    params: unknown,
  ): Promise<void> {
    try {
      const result = await this.#handlers.onRequest(method, params);
      this.#send({ id, result });
    } catch (cause) {
      this.#send({ id, error: { code: -32000, message: errorMessage(cause) } });
    }
  }

  #handleResponse(message: Envelope): void {
    const id = message.id;
    if (id === undefined) return;
    const pending = this.#pending.get(String(id));
    if (!pending) {
      this.#logger.debug({ id }, "Codex response without a pending request");
      return;
    }
    this.#pending.delete(String(id));
    if (message.error) {
      pending.reject(rpcError(pending.method, message.error.message));
      return;
    }
    pending.resolve(message.result);
  }

  #handleNotification(method: string, params: unknown): void {
    try {
      this.#handlers.onNotification(method, params);
    } catch (cause) {
      this.#logger.warn(
        { err: cause, method },
        "Codex notification handler failed",
      );
    }
  }

  #send(message: unknown): void {
    if (this.#closed) throw closedError();
    this.#output.write(`${JSON.stringify(message)}\n`);
  }

  #warnInvalid(line: string): void {
    this.#logger.warn(
      `Ignored Codex JSON-RPC message: ${line.slice(0, invalidLineLimit)}`,
    );
  }

  #fail(cause: unknown): void {
    this.#logger.warn({ err: cause }, "Codex stream interrupted");
    this.close();
  }
}

function closedError(): AppError {
  return new AppError("CODEX_CLOSED", "providers:errors.codexClosed");
}

function timeoutError(): AppError {
  return new AppError("CODEX_TIMEOUT", "providers:errors.codexTimeout");
}

function abortedError(): AppError {
  return new AppError("CODEX_ABORTED", "providers:errors.codexAborted");
}

function rpcError(method: string, message: string): AppError {
  return new AppError("CODEX_RPC_ERROR", "providers:errors.rpcRefused", {
    params: { method, message },
  });
}

function protocolError(method: string, cause: unknown): AppError {
  return new AppError("CODEX_PROTOCOL", "providers:errors.protocol", {
    cause,
    params: { method },
  });
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/** Reads one JSON message per line from Codex and writes replies on the same pipe. */
export function createRpcConnection(
  input: Readable,
  output: Writable,
  handlers: RpcHandlers,
  logger: Logger,
  options?: RpcConnectionOptions,
): RpcConnection {
  return new RpcConnectionImpl(input, output, handlers, logger, options);
}
