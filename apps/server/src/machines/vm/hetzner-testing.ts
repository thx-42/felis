import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { serverTypePages } from "./hetzner-testing-data.ts";

/**
 * A local stand-in for Hetzner Cloud's API, answering as its OpenAPI
 * document shows (docs.hetzner.cloud, cloud.spec.json): no real call, no cost.
 */
export type FakeHetzner = {
  url: string;
  /** Every call received, in order. */
  calls: { method: string; path: string; authorization: string }[];
  /** The bodies of `POST /servers`, in order. */
  created: Record<string, unknown>[];
  /** Servers by id, with their current status. */
  servers: Map<number, { name: string; status: string; ip: string }>;
  /** How many image deletions to refuse next, as an outage would. */
  refusedImageDeletes: number;
  /** How many server creations answer 500 after the server really exists. */
  failedCreateReplies: number;
  close(): Promise<void>;
};

export type FakeHetznerOptions = {
  token: string;
  /** The IPv4 given to created servers. */
  ip?: string;
  /** Runs before `POST /servers` answers, as the server boots. */
  onCreate?: (body: Record<string, unknown>) => Promise<void> | void;
  /** Reads of a new server answered "initializing" before "running". */
  readsBeforeRunning?: number;
  /** Snapshot actions stay "running" forever, as a stuck provider action. */
  stuckSnapshot?: boolean;
};

const action = (id: number, command: string, serverId: number) => ({
  id,
  command,
  status: "running",
  progress: 0,
  started: "2026-12-08T10:00:00Z",
  finished: null,
  resources: [{ id: serverId, type: "server" }],
  error: null,
});

function serverJson(id: number, name: string, status: string, ip: string) {
  return {
    id,
    name,
    status,
    created: "2026-12-08T10:00:00Z",
    public_net: {
      ipv4: { ip, blocked: false, dns_ptr: "static.example.com" },
      ipv6: null,
      floating_ips: [],
      firewalls: [],
    },
    labels: { "managed-by": "felis" },
  };
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

async function bodyOf(request: IncomingMessage): Promise<unknown> {
  let text = "";
  for await (const chunk of request) text += String(chunk);
  return text === "" ? undefined : JSON.parse(text);
}

type State = FakeHetzner & { options: FakeHetznerOptions; reads: number };

async function createServerReply(
  state: State,
  body: Record<string, unknown>,
): Promise<unknown> {
  state.created.push(body);
  const id = 4_200 + state.created.length;
  const ip = state.options.ip ?? "127.0.0.1";
  const name = String(body.name);
  state.servers.set(id, { name, status: "initializing", ip });
  await state.options.onCreate?.(body);
  if (state.failedCreateReplies > 0) {
    state.failedCreateReplies -= 1;
    throw new Error("reply lost after creating the server");
  }
  return {
    server: serverJson(id, name, "initializing", ip),
    action: action(1, "create_server", id),
    next_actions: [action(2, "start_server", id)],
    root_password: "never-read-by-felis",
  };
}

/** One server's read: "running" after the configured number of reads. */
function readServer(state: State, id: number): unknown {
  const server = state.servers.get(id);
  if (!server) return undefined;
  state.reads += 1;
  if (
    server.status === "initializing" &&
    state.reads > (state.options.readsBeforeRunning ?? 1)
  ) {
    server.status = "running";
  }
  return { server: serverJson(id, server.name, server.status, server.ip) };
}

const serverNotFound: [number, unknown] = [
  404,
  {
    error: { code: "not_found", message: "server not found", details: null },
  },
];

function listServersReply(
  state: State,
  name: string | null,
): [number, unknown] {
  const servers = [...state.servers.entries()]
    .filter(([, server]) => name === null || server.name === name)
    .map(([serverId, server]) =>
      serverJson(serverId, server.name, server.status, server.ip),
    );
  return [
    200,
    {
      servers,
      meta: {
        pagination: {
          page: 1,
          per_page: 50,
          previous_page: null,
          next_page: null,
          last_page: 1,
          total_entries: servers.length,
        },
      },
    },
  ];
}

async function route(
  state: State,
  request: IncomingMessage,
): Promise<[number, unknown]> {
  const url = new URL(request.url ?? "/", "http://fake");
  const method = request.method ?? "GET";
  const path = url.pathname.replace(/^\/v1/, "");
  const id = Number(/^\/servers\/(\d+)/.exec(path)?.[1]);
  if (method === "GET" && path === "/pricing") {
    return [200, { pricing: { currency: "EUR", vat_rate: "19.00" } }];
  }
  if (method === "GET" && path === "/server_types") {
    const page = Number(url.searchParams.get("page") ?? "1");
    const types = serverTypePages[page - 1] ?? [];
    const next = page < serverTypePages.length ? page + 1 : null;
    const pagination = {
      page,
      per_page: 50,
      previous_page: null,
      next_page: next,
      last_page: 2,
      total_entries: 2,
    };
    return [200, { server_types: types, meta: { pagination } }];
  }
  if (method === "POST" && path === "/servers") {
    const body = (await bodyOf(request)) as Record<string, unknown>;
    if (body.server_type === "unknown") {
      return [
        422,
        {
          error: {
            code: "invalid_input",
            message: "server type unknown not found",
            details: null,
          },
        },
      ];
    }
    return [201, await createServerReply(state, body)];
  }
  const actionId = /^\/actions\/(\d+)$/.exec(path)?.[1];
  if (method === "GET" && actionId) {
    if (state.options.stuckSnapshot) {
      return [200, { action: action(Number(actionId), "create_image", 0) }];
    }
    const done = { ...action(Number(actionId), "create_image", 0) };
    return [200, { action: { ...done, status: "success", progress: 100 } }];
  }
  if (method === "DELETE" && /^\/images\/\d+$/.test(path)) {
    return deleteImage(state);
  }
  if (method === "GET" && path === "/servers") {
    return listServersReply(state, url.searchParams.get("name"));
  }
  if (!state.servers.has(id)) return serverNotFound;
  if (method === "GET") return [200, readServer(state, id)];
  if (method === "DELETE") {
    state.servers.delete(id);
    return [200, { action: action(3, "delete_server", id) }];
  }
  const verb = /\/actions\/(\w+)$/.exec(path)?.[1];
  if (verb === "create_image") {
    const image = {
      id: 7_700 + id,
      type: "snapshot",
      status: "creating",
      description: "felis",
    };
    return [201, { image, action: action(4, "create_image", id) }];
  }
  if (verb === "shutdown" || verb === "poweron") {
    const server = state.servers.get(id);
    if (server) server.status = verb === "shutdown" ? "off" : "running";
    return [201, { action: action(5, `${verb}_server`, id) }];
  }
  return serverNotFound;
}

/** Deletes an image, unless the test asked for an outage. */
function deleteImage(state: State): [number, unknown] {
  if (state.refusedImageDeletes <= 0) return [204, null];
  state.refusedImageDeletes -= 1;
  return [503, { error: { code: "unavailable", message: "busy" } }];
}

export async function startFakeHetzner(
  options: FakeHetznerOptions,
): Promise<FakeHetzner> {
  const state = {
    url: "",
    calls: [],
    created: [],
    servers: new Map(),
    refusedImageDeletes: 0,
    failedCreateReplies: 0,
    close: async () => {},
    options,
    reads: 0,
  } as State;
  const server = createServer((request, response) => {
    const authorization = request.headers.authorization ?? "";
    state.calls.push({
      method: request.method ?? "",
      path: request.url ?? "",
      authorization,
    });
    if (authorization !== `Bearer ${options.token}`) {
      send(response, 401, {
        error: {
          code: "unauthorized",
          message: "unable to authenticate",
          details: null,
        },
      });
      return;
    }
    route(state, request).then(
      ([status, body]) => send(response, status, body),
      (error: unknown) =>
        send(response, 500, {
          error: {
            code: "server_error",
            message: String(error),
            details: null,
          },
        }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  state.url = `http://127.0.0.1:${port}/v1`;
  state.close = () =>
    new Promise<void>((resolve) => server.close(() => resolve()));
  return state;
}
