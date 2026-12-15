import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { md5FingerprintOf } from "./digitalocean.ts";

/**
 * A local stand-in for DigitalOcean's API, answering as its OpenAPI
 * document shows (github.com/digitalocean/openapi): no real call, no cost.
 */
export type FakeDigitalocean = {
  url: string;
  /** Every call received, in order. */
  calls: { method: string; path: string; authorization: string }[];
  /** The bodies of `POST /droplets`, in order. */
  created: Record<string, unknown>[];
  /** SSH keys on the account, by fingerprint. */
  keys: Map<string, { id: number; public_key: string }>;
  /** Droplets by id, with their current status. */
  droplets: Map<number, { name: string; status: string; ip: string }>;
  /** How many Droplet creations answer 500 after the Droplet really exists. */
  failedCreateReplies: number;
  close(): Promise<void>;
};

export type FakeDigitaloceanOptions = {
  token: string;
  /** The public IPv4 given to created Droplets. */
  ip?: string;
  /** Runs before `POST /droplets` answers, as the Droplet boots. */
  onCreate?: (body: Record<string, unknown>) => Promise<void> | void;
  /** Reads of a new Droplet answered "new" before "active". */
  readsBeforeActive?: number;
};

type State = FakeDigitalocean & {
  options: FakeDigitaloceanOptions;
  reads: number;
  snapshots: Map<number, { id: number; name: string }[]>;
};

type Reply = [number, unknown];

const action = (id: number, type: string, status: string) => ({
  id,
  status,
  type,
  started_at: "2026-12-08T10:00:00Z",
  completed_at: status === "completed" ? "2026-12-08T10:01:00Z" : null,
  resource_id: 1,
  resource_type: "droplet",
  region_slug: "fra1",
});

const dropletJson = (id: number, name: string, status: string, ip: string) => ({
  id,
  name,
  memory: 4096,
  vcpus: 2,
  disk: 80,
  status,
  created_at: "2026-12-08T10:00:00Z",
  size_slug: "s-2vcpu-4gb",
  networks: {
    v4: [
      { ip_address: "10.110.0.2", netmask: "255.255.240.0", type: "private" },
      { ip_address: ip, netmask: "255.255.240.0", type: "public" },
    ],
    v6: [],
  },
  tags: ["managed-by-felis"],
});

const size = (slug: string, extra: Record<string, unknown>) => ({
  slug,
  memory: 4096,
  vcpus: 2,
  disk: 80,
  transfer: 4.0,
  price_monthly: 24.0,
  price_hourly: 0.03571,
  regions: ["fra1", "ams3"],
  available: true,
  description: "Basic",
  ...extra,
});

/** Two pages of sizes, as `GET /sizes` paginates them. */
const sizePages = [
  [size("s-2vcpu-4gb", {}), size("s-8vcpu-16gb", { available: false })],
  [size("c-4", { vcpus: 4, memory: 8192, price_monthly: 84.0 })],
];

const notFound: Reply = [
  404,
  {
    id: "not_found",
    message: "The resource you were accessing could not be found.",
  },
];

function send(response: ServerResponse, status: number, body: unknown): void {
  if (status === 204) {
    response.writeHead(204, { "content-type": "application/json" });
    response.end();
    return;
  }
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

async function bodyOf(request: IncomingMessage): Promise<unknown> {
  let text = "";
  for await (const chunk of request) text += String(chunk);
  return text === "" ? undefined : JSON.parse(text);
}

function keyRoute(
  state: State,
  method: string,
  path: string,
  body: unknown,
): Reply {
  if (method === "POST" && path === "/account/keys") {
    const publicKey = String((body as { public_key: unknown }).public_key);
    const fingerprint = md5FingerprintOf(publicKey);
    const key = { id: 512_000 + state.keys.size, public_key: publicKey };
    state.keys.set(fingerprint, key);
    return [201, { ssh_key: { ...key, fingerprint, name: "felis" } }];
  }
  const fingerprint = /^\/account\/keys\/(.+)$/.exec(path)?.[1] ?? "";
  const key = state.keys.get(decodeURIComponent(fingerprint));
  if (method !== "GET" || !key) return notFound;
  return [200, { ssh_key: { ...key, fingerprint, name: "felis" } }];
}

async function createDroplet(
  state: State,
  body: Record<string, unknown>,
): Promise<Reply> {
  if (body.size === "unknown") {
    return [422, { id: "unprocessable_entity", message: "invalid size" }];
  }
  state.created.push(body);
  const id = 3_164_000 + state.created.length;
  const ip = state.options.ip ?? "127.0.0.1";
  const name = String(body.name);
  state.droplets.set(id, { name, status: "new", ip });
  await state.options.onCreate?.(body);
  if (state.failedCreateReplies > 0) {
    state.failedCreateReplies -= 1;
    throw new Error("reply lost after creating the Droplet");
  }
  const links = { actions: [{ id: 1, rel: "create", href: "" }] };
  return [202, { droplet: dropletJson(id, name, "new", ""), links }];
}

/** One Droplet's read: "active" after the configured number of reads. */
function readDroplet(state: State, id: number): Reply {
  const droplet = state.droplets.get(id);
  if (!droplet) return notFound;
  state.reads += 1;
  const limit = state.options.readsBeforeActive ?? 1;
  if (droplet.status === "new" && state.reads > limit) {
    droplet.status = "active";
  }
  return [
    200,
    { droplet: dropletJson(id, droplet.name, droplet.status, droplet.ip) },
  ];
}

function dropletAction(state: State, id: number, body: unknown): Reply {
  const droplet = state.droplets.get(id);
  const { type, name } = body as { type: string; name?: string };
  if (!droplet) return notFound;
  if (type === "shutdown") droplet.status = "off";
  if (type === "power_on") droplet.status = "active";
  if (type === "snapshot") {
    const list = state.snapshots.get(id) ?? [];
    list.push({ id: 7_700_000 + id, name: name ?? "" });
    state.snapshots.set(id, list);
    return [201, { action: action(36_000 + id, type, "in-progress") }];
  }
  return [201, { action: action(35_000 + id, type, "completed") }];
}

async function dropletRoute(
  state: State,
  request: IncomingMessage,
  path: string,
): Promise<Reply> {
  const method = request.method ?? "GET";
  const id = Number(/^\/droplets\/(\d+)/.exec(path)?.[1]);
  if (method === "POST" && path === "/droplets") {
    const body = (await bodyOf(request)) as Record<string, unknown>;
    return createDroplet(state, body);
  }
  if (method === "GET" && path === "/droplets") {
    const url = new URL(request.url ?? "/", "http://fake");
    const name = url.searchParams.get("name");
    const droplets = [...state.droplets.entries()]
      .filter(([, droplet]) => name === null || droplet.name === name)
      .map(([dropletId, droplet]) =>
        dropletJson(dropletId, droplet.name, droplet.status, droplet.ip),
      );
    return [200, { droplets, links: {}, meta: { total: droplets.length } }];
  }
  if (!state.droplets.has(id)) return notFound;
  if (path.endsWith("/actions") && method === "POST") {
    return dropletAction(state, id, await bodyOf(request));
  }
  if (path.endsWith("/snapshots")) {
    const snapshots = (state.snapshots.get(id) ?? []).map((snapshot) => ({
      ...snapshot,
      type: "snapshot",
      regions: ["fra1"],
      min_disk_size: 80,
      size_gigabytes: 2.3,
    }));
    return [200, { snapshots, links: {}, meta: { total: snapshots.length } }];
  }
  if (method === "DELETE") {
    state.droplets.delete(id);
    return [204, null];
  }
  return readDroplet(state, id);
}

async function route(state: State, request: IncomingMessage): Promise<Reply> {
  const url = new URL(request.url ?? "/", "http://fake");
  const method = request.method ?? "GET";
  const path = url.pathname.replace(/^\/v2/, "");
  if (method === "GET" && path === "/sizes") {
    const page = Number(url.searchParams.get("page") ?? "1");
    const next = page < sizePages.length ? `${state.url}/sizes?page=2` : null;
    const links = { pages: next ? { next, last: next } : {} };
    const sizes = sizePages[page - 1] ?? [];
    return [200, { sizes, links, meta: { total: 3 } }];
  }
  if (path.startsWith("/account/keys")) {
    return keyRoute(state, method, path, await bodyOf(request));
  }
  const actionId = /^\/actions\/(\d+)$/.exec(path)?.[1];
  if (method === "GET" && actionId) {
    return [200, { action: action(Number(actionId), "snapshot", "completed") }];
  }
  const snapshotId = /^\/snapshots\/(\d+)$/.exec(path)?.[1];
  if (method === "DELETE" && snapshotId) return [204, null];
  if (path.startsWith("/droplets")) return dropletRoute(state, request, path);
  return notFound;
}

export async function startFakeDigitalocean(
  options: FakeDigitaloceanOptions,
): Promise<FakeDigitalocean> {
  const state = {
    url: "",
    calls: [],
    created: [],
    keys: new Map(),
    droplets: new Map(),
    failedCreateReplies: 0,
    snapshots: new Map(),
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
        id: "unauthorized",
        message: "Unable to authenticate you.",
      });
      return;
    }
    route(state, request).then(
      ([status, body]) => send(response, status, body),
      (error: unknown) =>
        send(response, 500, { id: "server_error", message: String(error) }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  state.url = `http://127.0.0.1:${port}/v2`;
  state.close = () =>
    new Promise<void>((resolve) => server.close(() => resolve()));
  return state;
}
