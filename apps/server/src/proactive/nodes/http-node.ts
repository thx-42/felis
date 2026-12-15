import { httpOriginIsLiteral, type WorkflowNode } from "@felis/shared";
import { AppError } from "../../errors.ts";
import {
  type AddressLookup,
  assertEgressAllowed,
  EgressError,
} from "../../net/egress.ts";
import { fillWithSecrets } from "../workflow-graph.ts";
import type { NodeOutcome, NodeRun } from "../workflow-run.ts";

type HttpNode = Extract<WorkflowNode, { type: "http" }>;

export type HttpNodeDeps = {
  /** Resolves one `{{vault:name}}` of the workspace into its value. */
  resolveSecret: (workspaceId: string, ref: string) => string;
  /** Hides every known secret value in a text. */
  mask: (text: string) => string;
  /** Defaults to the global fetch. */
  fetch?: typeof fetch;
  /** Test seam for local mock servers; never set in production. */
  allowPrivateHosts?: boolean;
  /** Resolves hostnames; the system DNS by default. */
  lookup?: AddressLookup;
};

const maxBody = 100_000;
const maxRedirects = 5;
const timeoutMs = 30_000;
const redirectStatuses = new Set([301, 302, 303, 307, 308]);

function fillHeaders(
  run: NodeRun<HttpNode>,
  resolve: (ref: string) => string,
): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(run.node.config.headers)) {
    headers.set(name, fillWithSecrets(value, run.values, resolve));
  }
  if (!headers.has("user-agent")) headers.set("user-agent", "felis");
  return headers;
}

/** A network failure keeps the filled URL, before its secrets are replaced. */
function failed(url: string, cause: unknown): AppError {
  return new AppError("HTTP_NODE_FAILED", "runs:errors.httpNodeFailed", {
    params: { url },
    cause,
  });
}

function blocked(url: string, cause: EgressError): AppError {
  return new AppError("HTTP_NODE_BLOCKED", "runs:errors.httpNodeBlocked", {
    params: { url },
    cause,
  });
}

async function checkedUrl(
  deps: HttpNodeDeps,
  rawUrl: string,
  filledUrl: string,
): Promise<URL> {
  try {
    return await assertEgressAllowed(rawUrl, {
      protocols: ["http:", "https:"],
      ...(deps.allowPrivateHosts === undefined
        ? {}
        : { allowPrivate: deps.allowPrivateHosts }),
      ...(deps.lookup === undefined ? {} : { lookup: deps.lookup }),
    });
  } catch (error) {
    if (error instanceof EgressError) throw blocked(filledUrl, error);
    throw error;
  }
}

function nextRequest(
  status: number,
  method: string,
  body: string | undefined,
): { method: string; body: string | undefined } {
  const rewritten =
    status === 303 ||
    ((status === 301 || status === 302) &&
      method !== "GET" &&
      method !== "HEAD");
  return rewritten ? { method: "GET", body: undefined } : { method, body };
}

async function callFollowingRedirects(
  deps: HttpNodeDeps,
  input: {
    url: string;
    filledUrl: string;
    method: string;
    headers: Headers;
    body: string | undefined;
    signal: AbortSignal;
    fetchImpl: typeof fetch;
  },
): Promise<Response> {
  let current = input.url;
  let method = input.method;
  let body = input.body;
  for (let hops = 0; ; hops += 1) {
    await checkedUrl(deps, current, input.filledUrl);
    const response = await input.fetchImpl(current, {
      method,
      headers: input.headers,
      signal: input.signal,
      redirect: "manual",
      ...(body === undefined ? {} : { body }),
    });
    const location = response.headers.get("location");
    if (!redirectStatuses.has(response.status) || location === null) {
      return response;
    }
    await response.body?.cancel().catch(() => undefined);
    if (hops >= maxRedirects) throw new Error("Too many redirects");
    let target: string;
    try {
      target = new URL(location, current).toString();
    } catch (cause) {
      throw new Error("Bad redirect location", { cause });
    }
    current = target;
    ({ method, body } = nextRequest(response.status, method, body));
  }
}

/** Reads at most `maxBytes` of the body, cancelling the rest of the stream. */
async function readCapped(
  response: Response,
  maxBytes: number,
): Promise<string> {
  if (response.body === null) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const room = maxBytes - total;
      if (value.byteLength >= room) {
        if (room > 0) chunks.push(value.subarray(0, room));
        total = maxBytes;
        await reader.cancel().catch(() => undefined);
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total).toString("utf8");
}

/** Calls the URL; any status is a result, only a network failure is an error. */
export async function runHttpNode(
  deps: HttpNodeDeps,
  run: NodeRun<HttpNode>,
): Promise<NodeOutcome> {
  const { config } = run.node;
  if (!httpOriginIsLiteral(config.url)) {
    throw new AppError("HTTP_NODE_ORIGIN", "runs:errors.httpNodeOrigin");
  }
  // The line kept on failure shows the values, never the secrets.
  const filledUrl = run.fill(config.url);
  const resolve = (ref: string) => deps.resolveSecret(run.workspaceId, ref);
  const url = fillWithSecrets(config.url, run.values, resolve);
  const headers = fillHeaders(run, resolve);
  const body =
    config.body === undefined
      ? undefined
      : fillWithSecrets(config.body, run.values, resolve);
  const fetchImpl = deps.fetch ?? globalThis.fetch;
  const signal = AbortSignal.any([run.signal, AbortSignal.timeout(timeoutMs)]);
  let response: Response;
  let text: string;
  try {
    response = await callFollowingRedirects(deps, {
      url,
      filledUrl,
      method: config.method,
      headers,
      body,
      signal,
      fetchImpl,
    });
    text = await readCapped(response, maxBody);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw failed(filledUrl, error);
  }
  return {
    status: "done",
    output: {
      status: String(response.status),
      body: deps.mask(text),
    },
  };
}
