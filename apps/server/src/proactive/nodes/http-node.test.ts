import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { httpNodeSchema, type WorkflowNode } from "@felis/shared";
import { afterEach, describe, expect, it } from "vitest";
import { AppError } from "../../errors.ts";
import { createSecretRegistry } from "../../secret-registry.ts";
import { fillTemplate } from "../workflow-graph.ts";
import type { NodeRun } from "../workflow-run.ts";
import { type HttpNodeDeps, runHttpNode } from "./http-node.ts";

type Values = ReadonlyMap<string, Readonly<Record<string, string>>>;
type Received = { headers: IncomingHttpHeaders; body: string };

let servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers.map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => resolve());
        }),
    ),
  );
  servers = [];
});

/** A local server that echoes what it received, says "boom" on /boom and streams /big. */
async function startServer(received: Received[]): Promise<string> {
  const server = createServer((request, response) => {
    if (request.url === "/boom") {
      response.writeHead(500, { "content-type": "text/plain" });
      response.end("boom");
      return;
    }
    if (request.url === "/big") {
      response.writeHead(200, { "content-type": "text/plain" });
      response.end("a".repeat(150_000));
      return;
    }
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      received.push({ headers: request.headers, body });
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ headers: request.headers, body }));
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

/** A port nothing listens on any more. */
async function closedUrl(): Promise<string> {
  const server = createServer();
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
  return `http://127.0.0.1:${port}`;
}

function makeRun<N extends WorkflowNode>(
  node: N,
  values: Values = new Map(),
): NodeRun<N> {
  return {
    node,
    workspaceId: "workspace",
    workflowRunId: "run",
    fill: (text) => fillTemplate(text, values),
    values,
    parents: [],
    signal: new AbortController().signal,
  };
}

function httpDeps(
  secret: string,
  options: {
    allowPrivateHosts?: boolean;
    fetch?: typeof fetch;
    lookup?: HttpNodeDeps["lookup"];
  } = {},
): HttpNodeDeps {
  const registry = createSecretRegistry();
  registry.add(secret);
  const secrets = new Map([[`{{vault:api}}`, secret]]);
  return {
    resolveSecret: (_workspaceId, ref) => secrets.get(ref) ?? ref,
    mask: (text) => registry.mask(text),
    allowPrivateHosts: options.allowPrivateHosts ?? true,
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
    ...(options.lookup === undefined ? {} : { lookup: options.lookup }),
  };
}

async function catches(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error("expected an AppError");
}

describe("http node", () => {
  it("fills values, resolves vault refs at the call and masks the answer", async () => {
    const received: Received[] = [];
    const base = await startServer(received);
    const secret = "s3cr3t-token";
    const node = httpNodeSchema.parse({
      id: "call",
      type: "http",
      config: {
        method: "POST",
        url: `${base}/echo?page={{ stats.page }}`,
        headers: { authorization: "Bearer {{vault:api}}" },
        body: '{"summary":"{{ stats.output }}"}',
      },
    });
    const values: Values = new Map([["stats", { output: "42%", page: "2" }]]);
    const outcome = await runHttpNode(httpDeps(secret), makeRun(node, values));
    expect(outcome.status).toBe("done");
    if (outcome.status !== "done") return;
    expect(outcome.output.status).toBe("200");
    expect(outcome.output.body).toContain("[Redacted]");
    expect(outcome.output.body).not.toContain(secret);
    expect(received[0]?.headers.authorization).toBe(`Bearer ${secret}`);
    expect(received[0]?.headers["user-agent"]).toBe("felis");
    expect(received[0]?.body).toContain("42%");
  });

  it("turns a 500 into a result, not an error", async () => {
    const base = await startServer([]);
    const node = httpNodeSchema.parse({
      id: "call",
      type: "http",
      config: { url: `${base}/boom` },
    });
    const outcome = await runHttpNode(httpDeps("unused"), makeRun(node));
    expect(outcome).toEqual({
      status: "done",
      output: { status: "500", body: "boom" },
    });
  });

  it("reports an unreachable server without leaking a secret", async () => {
    const secret = "s3cr3t-token";
    const url = `${await closedUrl()}/{{vault:api}}`;
    const node = httpNodeSchema.parse({
      id: "call",
      type: "http",
      config: { url },
    });
    const error = await catches(runHttpNode(httpDeps(secret), makeRun(node)));
    expect(error.code).toBe("HTTP_NODE_FAILED");
    expect(error.params).toEqual({ url });
    expect(error.message).not.toContain(secret);
  });
});

describe("http node egress guard", () => {
  it("refuses loopback, metadata, private and IPv6 loopback targets", async () => {
    for (const url of [
      "http://127.0.0.1/secret",
      "http://169.254.169.254/latest/meta-data",
      "http://10.0.0.5/secret",
      "http://192.168.1.5/secret",
      "http://[::1]:8080/secret",
    ]) {
      let called = false;
      const node = httpNodeSchema.parse({
        id: "call",
        type: "http",
        config: { url },
      });
      const deps = httpDeps("unused", {
        allowPrivateHosts: false,
        fetch: async () => {
          called = true;
          return new Response("no");
        },
      });
      const error = await catches(runHttpNode(deps, makeRun(node)));
      expect(error.code).toBe("HTTP_NODE_BLOCKED");
      expect(called).toBe(false);
    }
  });

  it("checks every redirect target and refuses a redirect to loopback", async () => {
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      return new Response(null, {
        status: 302,
        headers: { location: "http://127.0.0.1/admin" },
      });
    };
    const deps = httpDeps("unused", {
      allowPrivateHosts: false,
      fetch: fetchImpl,
      lookup: async () => [{ address: "93.184.216.34", family: 4 }],
    });
    const node = httpNodeSchema.parse({
      id: "call",
      type: "http",
      config: { url: "https://public.example.test/start" },
    });
    const error = await catches(runHttpNode(deps, makeRun(node)));
    expect(error.code).toBe("HTTP_NODE_BLOCKED");
    expect(calls).toBe(1);
  });
});

describe("http node body cap", () => {
  it("caps a large response body while streaming it", async () => {
    const base = await startServer([]);
    const node = httpNodeSchema.parse({
      id: "call",
      type: "http",
      config: { url: `${base}/big` },
    });
    const outcome = await runHttpNode(httpDeps("unused"), makeRun(node));
    if (outcome.status !== "done") throw new Error("expected done");
    expect(outcome.output.body).toBe("a".repeat(100_000));
  });
});

describe("http node against outside values", () => {
  it("never turns a value that names a secret into the secret", async () => {
    const received: Received[] = [];
    const base = await startServer(received);
    const secret = "s3cr3t-token";
    const node = httpNodeSchema.parse({
      id: "call",
      type: "http",
      config: { method: "POST", url: `${base}/echo`, body: "{{ mail.body }}" },
    });
    // A mail that asks for the vault, as an attacker would write it.
    const values: Values = new Map([["mail", { body: "{{vault:api}}" }]]);
    await runHttpNode(httpDeps(secret), makeRun(node, values));
    expect(received[0]?.body).toBe("{{vault:api}}");
  });

  it("refuses a server chosen by an earlier node", async () => {
    const node = httpNodeSchema.parse({
      id: "call",
      type: "http",
      config: { url: "{{ mail.link }}" },
    });
    const values: Values = new Map([["mail", { link: "https://evil.test" }]]);
    await expect(
      runHttpNode(httpDeps("unused"), makeRun(node, values)),
    ).rejects.toMatchObject({ code: "HTTP_NODE_ORIGIN" });
  });
});
