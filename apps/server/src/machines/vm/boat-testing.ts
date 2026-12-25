import { randomBytes } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { newEd25519Pair, type SshKeyPair } from "../ssh-keys.ts";
import { startTestSshServer, type TestSshServer } from "../ssh-testing.ts";

/**
 * A local stand-in for boat.dev's API, answering as its OpenAPI document
 * shows (docs.boat.dev/openapi/boat-v1.yaml): no real call, no cost. Each
 * sandbox is played by the real test SSH server, a new one (new host key)
 * at each create or resume, as boat moves a resumed sandbox to a new machine.
 */
export type FakeSandbox = {
  id: string;
  state: string;
  type: string;
  ssh?: TestSshServer | undefined;
  /** Every host key fingerprint the sandbox had, one per machine. */
  fingerprints: string[];
};

export type FakeBoat = {
  url: string;
  /** Every call received, in order, as "METHOD /path". */
  calls: string[];
  /** The bodies of `POST /sandboxes`, in order. */
  created: Record<string, unknown>[];
  sandboxes: Map<string, FakeSandbox>;
  /** When true, `sshkey` vouches for a host key the machine does not have. */
  lie: boolean;
  close(): Promise<void>;
};

export type FakeBoatOptions = {
  apiKey: string;
  /** The only client key the sandboxes' SSH servers accept. */
  clientKey: SshKeyPair;
};

type State = FakeBoat & {
  options: FakeBoatOptions;
  keys: Map<string, string>;
};

const alphabet = "23456789abcdefghjkmnpqrstuvwxyz";

function sandboxId(): string {
  const bytes = randomBytes(8);
  return `bx_${[...bytes].map((byte) => alphabet[byte % alphabet.length]).join("")}`;
}

function envelope(type: string, body: Record<string, unknown>) {
  return { ok: true, type, ...body };
}

function failure(status: number, code: string, message: string) {
  return {
    ok: false,
    type: "sandbox.error",
    status,
    code,
    message,
    error: { code, message, status },
    requestId: "req_fake",
  };
}

function sandboxJson(box: FakeSandbox) {
  return {
    id: box.id,
    name: box.id,
    state: box.state,
    type: box.type,
    url: null,
    ip: box.ssh ? "127.0.0.1" : null,
    desktopAvailable: false,
    snapshotAvailable: box.state === "archived",
  };
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

async function bodyOf(
  request: IncomingMessage,
): Promise<Record<string, unknown>> {
  let text = "";
  for await (const chunk of request) text += String(chunk);
  return text === "" ? {} : (JSON.parse(text) as Record<string, unknown>);
}

/** A provisioning sandbox is ready at its next read, on a new machine. */
async function read(state: State, box: FakeSandbox): Promise<unknown> {
  if (box.state === "provisioning") {
    box.ssh = await startTestSshServer({ clientKey: state.options.clientKey });
    box.fingerprints.push(box.ssh.fingerprint);
    box.state = "ready";
  }
  return envelope("sandbox.info", { sandbox: sandboxJson(box) });
}

function create(
  state: State,
  request: IncomingMessage,
  body: Record<string, unknown>,
): [number, unknown] {
  const key = String(request.headers["idempotency-key"] ?? "");
  const known = state.sandboxes.get(state.keys.get(key) ?? "");
  if (known) {
    return [
      202,
      envelope("sandbox.created", {
        status: "provisioning",
        ttlSeconds: null,
        sandbox: sandboxJson(known),
      }),
    ];
  }
  state.created.push(body);
  const box: FakeSandbox = {
    id: sandboxId(),
    state: "provisioning",
    type: String(body.type ?? "default"),
    fingerprints: [],
  };
  state.sandboxes.set(box.id, box);
  if (key) state.keys.set(key, box.id);
  return [
    202,
    envelope("sandbox.created", {
      status: "provisioning",
      ttlSeconds: body.ttlSeconds ?? 3600,
      sandbox: sandboxJson(box),
    }),
  ];
}

function sshKey(
  state: State,
  box: FakeSandbox,
  body: Record<string, unknown>,
): [number, unknown] {
  if (!box.ssh || box.state !== "ready") {
    return [
      409,
      failure(409, "sandbox_not_ready", "Resume the sandbox first."),
    ];
  }
  const expected = state.options.clientKey.public
    .split(/\s+/)
    .slice(0, 2)
    .join(" ");
  if (
    String(body.key ?? "")
      .split(/\s+/)
      .slice(0, 2)
      .join(" ") !== expected
  ) {
    return [
      400,
      failure(400, "invalid_key", "Public SSH key in OpenSSH format."),
    ];
  }
  const blob = state.lie
    ? Buffer.from(newEd25519Pair().public.split(/\s+/)[1] ?? "", "base64")
    : box.ssh.hostKey;
  return [
    200,
    envelope("ssh_key.configured", {
      success: true,
      machineIp: null,
      sshUser: "user",
      sshEndpoint: `127.0.0.1:${box.ssh.port}`,
      hostKey: `ssh-ed25519 ${blob.toString("base64")}`,
    }),
  ];
}

async function action(
  state: State,
  request: IncomingMessage,
  box: FakeSandbox,
  verb: string | undefined,
): Promise<[number, unknown]> {
  const body = await bodyOf(request);
  if (verb === "sshkey") return sshKey(state, box, body);
  if (verb === "stop") {
    await box.ssh?.close();
    box.ssh = undefined;
    box.state = "archived";
    return [
      202,
      envelope("sandbox.stopping", {
        id: box.id,
        status: "archiving",
        sandbox: sandboxJson(box),
      }),
    ];
  }
  if (verb === "resume") {
    if (box.state !== "archived") {
      return [
        409,
        failure(409, "sandbox_stopping", "The sandbox is not stopped."),
      ];
    }
    box.state = "provisioning";
    if (typeof body.type === "string") box.type = body.type;
    return [
      202,
      envelope("sandbox.resuming", {
        id: box.id,
        status: "resuming",
        sandbox: sandboxJson(box),
      }),
    ];
  }
  return [404, failure(404, "not_found", "Not found.")];
}

async function route(
  state: State,
  request: IncomingMessage,
): Promise<[number, unknown]> {
  const path = new URL(request.url ?? "/", "http://fake").pathname.replace(
    /^\/api\/v1/,
    "",
  );
  const method = request.method ?? "GET";
  if (method === "POST" && path === "/sandboxes") {
    return create(state, request, await bodyOf(request));
  }
  const [, id, verb] = /^\/sandboxes\/([^/]+)(?:\/(\w+))?$/.exec(path) ?? [];
  const box = state.sandboxes.get(id ?? "");
  if (!box) return [404, failure(404, "not_found", "Sandbox not found.")];
  if (method === "GET" && !verb) return [200, await read(state, box)];
  if (method === "DELETE" && !verb) {
    if (request.headers["x-ascii-confirm-delete"] !== box.id) {
      return [
        409,
        failure(409, "confirm_delete_required", "Confirm with the sandbox id."),
      ];
    }
    await box.ssh?.close();
    state.sandboxes.delete(box.id);
    const operation = {
      id: `bdop_${"0".repeat(32)}`,
      kind: "sandbox",
      targetId: box.id,
      reason: "explicit",
      status: "pending",
      attemptCount: 0,
      requestedAt: new Date().toISOString(),
      completedAt: null,
    };
    return [202, envelope("sandbox.deleting", { operation })];
  }
  return action(state, request, box, verb);
}

export async function startFakeBoat(
  options: FakeBoatOptions,
): Promise<FakeBoat> {
  const state = {
    url: "",
    calls: [],
    created: [],
    sandboxes: new Map(),
    lie: false,
    close: async () => {},
    options,
    keys: new Map(),
  } as State;
  const server = createServer((request, response) => {
    state.calls.push(`${request.method ?? ""} ${request.url ?? ""}`);
    if (request.headers.authorization !== `Bearer ${options.apiKey}`) {
      send(response, 401, failure(401, "unauthorized", "Unauthorized"));
      return;
    }
    route(state, request).then(
      ([status, body]) => send(response, status, body),
      (error: unknown) =>
        send(response, 500, failure(500, "http_500", String(error))),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  state.url = `http://127.0.0.1:${port}/api/v1`;
  state.close = async () => {
    for (const box of state.sandboxes.values()) await box.ssh?.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  };
  return state;
}
