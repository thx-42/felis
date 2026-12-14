import {
  createServer as createHttpServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { sleep } from "./harness.ts";

type Script = {
  chunks: string[];
  blockAfter?: number;
  /** A tool call sent after the text, as a model with tools would. */
  tool?: { name: string; input: unknown };
  /** The same, built from the request: to reuse what a tool just answered. */
  toolFrom?: (body: string) => { name: string; input: unknown };
  /** Only for a request whose body says this: a background run passes it by. */
  for?: string;
};

export type ProviderCall = {
  path: string;
  authorization?: string;
  userAgent?: string;
  body?: string;
};

export type FakeProvider = {
  baseUrl: string;
  calls: ProviderCall[];
  queue(...scripts: Script[]): void;
  /** Drops the answers nobody asked for: a failed step must not shift the next ones. */
  forget(): void;
  waitBlocked(timeoutMs?: number): Promise<void>;
  release(): void;
  close(): Promise<void>;
};

type Deferred = { promise: Promise<void>; resolve(): void };

function deferred(): Deferred {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve: () => resolve() };
}

function sse(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

function deltaChunk(content: string): string {
  return sse({
    id: "chatcmpl-e2e",
    object: "chat.completion.chunk",
    created: 0,
    model: "demo",
    choices: [{ index: 0, delta: { content }, finish_reason: null }],
  });
}

let toolCalls = 0;

function toolChunk(tool: { name: string; input: unknown }): string {
  const call = {
    index: 0,
    // Unique, as a real provider's: a repeated id reads as a resumed call.
    id: `call-e2e-${++toolCalls}`,
    type: "function",
    function: { name: tool.name, arguments: JSON.stringify(tool.input) },
  };
  return sse({
    id: "chatcmpl-e2e",
    object: "chat.completion.chunk",
    created: 0,
    model: "demo",
    choices: [{ index: 0, delta: { tool_calls: [call] }, finish_reason: null }],
  });
}

function endChunk(reason: "stop" | "tool_calls"): string {
  return sse({
    id: "chatcmpl-e2e",
    object: "chat.completion.chunk",
    created: 0,
    model: "demo",
    choices: [{ index: 0, delta: {}, finish_reason: reason }],
    usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 },
  });
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

type Control = {
  scripts: Script[];
  calls: ProviderCall[];
  blocked: Deferred;
  released: Deferred;
};

function write(response: ServerResponse, data: string): void {
  if (!response.destroyed) response.write(data);
}

async function streamScript(
  response: ServerResponse,
  script: Script,
  control: Control,
  body: string,
): Promise<void> {
  response.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
  });
  response.on("error", () => undefined);
  const cut = script.blockAfter ?? script.chunks.length;
  for (const content of script.chunks.slice(0, cut)) {
    write(response, deltaChunk(content));
  }
  if (script.blockAfter !== undefined) {
    const released = control.released.promise;
    control.blocked.resolve();
    await released;
  }
  for (const content of script.chunks.slice(cut)) {
    write(response, deltaChunk(content));
  }
  const tool = script.toolFrom?.(body) ?? script.tool;
  if (tool) write(response, toolChunk(tool));
  write(response, endChunk(tool ? "tool_calls" : "stop"));
  write(response, "data: [DONE]\n\n");
  if (!response.destroyed) response.end();
}

function answerWithoutStream(response: ServerResponse, content: string): void {
  response.writeHead(200, { "content-type": "application/json" });
  response.end(
    JSON.stringify({
      id: "titled",
      object: "chat.completion",
      choices: [
        {
          index: 0,
          message: { role: "assistant", content },
          finish_reason: "stop",
        },
      ],
    }),
  );
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  control: Control,
): Promise<void> {
  const path = request.url ?? "";
  const authorization = request.headers.authorization;
  const userAgent = request.headers["user-agent"];
  const call: ProviderCall = {
    path,
    ...(authorization && { authorization }),
    ...(userAgent && { userAgent }),
  };
  control.calls.push(call);
  if (request.method === "GET" && path.endsWith("/models")) {
    request.resume();
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ object: "list", data: [{ id: "demo" }] }));
    return;
  }
  if (request.method === "POST" && path.endsWith("/chat/completions")) {
    call.body = await readBody(request);
    const body = call.body;
    // A session's name is read apart: it takes no scripted answer.
    if (body.includes("sessionTitle")) {
      // Nor does it count as one of the turns the journey reads back.
      control.calls.splice(control.calls.indexOf(call), 1);
      answerWithoutStream(response, '{"sessionTitle":""}');
      return;
    }
    const at = control.scripts.findIndex(
      (entry) => entry.for === undefined || body.includes(entry.for),
    );
    const [script] = at < 0 ? [] : control.scripts.splice(at, 1);
    if (!script) throw new Error(`Aucun scénario prévu pour ${path}.`);
    // A question asked apart, such as whether a goal is reached, in one piece.
    if (!body.includes('"stream":true')) {
      answerWithoutStream(response, script.chunks.join(""));
      return;
    }
    await streamScript(response, script, control, call.body);
    return;
  }
  request.resume();
  response.writeHead(404, { "content-type": "application/json" });
  response.end(JSON.stringify({ error: "not found" }));
}

/** A local OpenAI-compatible API whose answers can be held mid-stream. */
export async function createFakeProvider(): Promise<FakeProvider> {
  const control: Control = {
    scripts: [],
    calls: [],
    blocked: deferred(),
    released: deferred(),
  };
  const http = createHttpServer((request, response) => {
    void handleRequest(request, response, control).catch((error: unknown) => {
      if (!response.headersSent) {
        response.writeHead(500, { "content-type": "application/json" });
        response.end(
          JSON.stringify({
            error: error instanceof Error ? error.message : "provider error",
          }),
        );
        return;
      }
      response.destroy();
    });
  });
  await new Promise<void>((resolve, reject) => {
    http.once("error", reject);
    http.listen(0, "127.0.0.1", resolve);
  });
  const address = http.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}/v1`,
    calls: control.calls,
    queue: (...entries) => control.scripts.push(...entries),
    forget: () => {
      control.scripts.length = 0;
    },
    waitBlocked: (timeoutMs = 5_000) =>
      Promise.race([
        control.blocked.promise,
        sleep(timeoutMs).then(() => {
          throw new Error(
            `Le faux fournisseur n’a pas bloqué une réponse en ${timeoutMs} ms.`,
          );
        }),
      ]),
    release: () => {
      control.released.resolve();
      control.released = deferred();
      control.blocked = deferred();
    },
    close: async () => {
      control.released.resolve();
      http.closeAllConnections();
      await new Promise<void>((resolve) => http.close(() => resolve()));
    },
  };
}
