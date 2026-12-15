import { type VmSize, z } from "@felis/shared";
import { AppError } from "../../errors.ts";

/**
 * boat.dev's public API (docs.boat.dev/api/v1, OpenAPI
 * docs.boat.dev/openapi/boat-v1.yaml, read 2026-12-08).
 */
export const boatBaseUrl = "https://boat.dev/api/v1";

/** The only sizes boat has (docs.boat.dev/machines): its API does not list them. */
export const boatSizeIds = ["small", "default", "large", "xlarge"] as const;
export type BoatSize = (typeof boatSizeIds)[number];

/** The table of docs.boat.dev/machines and /pricing, in US dollars per hour. */
const sizeTable: Record<
  BoatSize,
  { cores: number; memoryGb: number; diskGb: number; hourly: number }
> = {
  small: { cores: 2, memoryGb: 4, diskGb: 51, hourly: 0.018 },
  default: { cores: 4, memoryGb: 8, diskGb: 51, hourly: 0.036 },
  large: { cores: 8, memoryGb: 16, diskGb: 111, hourly: 0.072 },
  xlarge: { cores: 16, memoryGb: 32, diskGb: 251, hourly: 0.2 },
};

/** boat bills by the second and has no region: one price, a month being 730 h. */
export function boatSizes(): VmSize[] {
  return boatSizeIds.map((id) => {
    const size = sizeTable[id];
    return {
      id,
      cores: size.cores,
      memoryGb: size.memoryGb,
      diskGb: size.diskGb,
      arch: "x86_64",
      currency: "USD",
      prices: [
        {
          region: "boat",
          hourly: size.hourly,
          monthly: Math.round(size.hourly * 730 * 100) / 100,
        },
      ],
    };
  });
}

/** The smallest boat size that holds a project's processors and memory. */
export function boatSizeFor(cpus: number, memoryBytes: number): BoatSize {
  const found = boatSizeIds.find(
    (id) =>
      sizeTable[id].cores >= cpus &&
      sizeTable[id].memoryGb * 1024 ** 3 >= memoryBytes,
  );
  if (!found) {
    throw new AppError("VM_SIZE_UNAVAILABLE", "machines:errors.vmSizeTooBig");
  }
  return found;
}

const sandboxStateSchema = z.enum([
  "init",
  "provisioning",
  "provisioned",
  "cloning",
  "ready",
  "idle",
  "running",
  "archiving",
  "archived",
  "error",
  "cancelled",
]);
export type BoatState = z.infer<typeof sandboxStateSchema>;

const sandboxSchema = z.object({
  id: z.string(),
  state: sandboxStateSchema,
  error: z.string().nullable().optional(),
});

const sandboxReplySchema = z.object({
  ok: z.literal(true),
  sandbox: sandboxSchema,
});

const sshKeyReplySchema = z.object({
  ok: z.literal(true),
  machineIp: z.string().nullable(),
  sshUser: z.string().optional(),
  sshEndpoint: z.string().nullable().optional(),
  hostKey: z.string().regex(/^[a-z0-9-]+ [A-Za-z0-9+/=]+/),
});

const errorSchema = z.object({
  ok: z.literal(false),
  code: z.string(),
  message: z.string(),
});

const anyReply = z.object({ ok: z.literal(true) }).loose();

/** Where felis's SSH reaches a sandbox, and the host key the API vouches for. */
export type BoatSsh = {
  host: string;
  port: number;
  username: string;
  /** The OpenSSH public line of the sandbox's host key. */
  hostKey: string;
};

/** A boat call that failed: its HTTP status and boat's stable code. */
export class BoatError extends AppError {
  readonly status: number;
  readonly boatCode: string;

  constructor(status: number, boatCode: string, detail: string) {
    super("VM_PROVIDER_FAILED", "machines:errors.vmProviderFailed", {
      params: { status, detail },
    });
    this.status = status;
    this.boatCode = boatCode;
  }
}

export type BoatOptions = {
  /** The account's API key, resolved from the vault for these calls only. */
  apiKey: string;
  /** Tests point this at a local fake. */
  baseUrl?: string | undefined;
  /** How long one call may take before it counts as unreachable. */
  requestTimeoutMs?: number | undefined;
};

type Request = {
  method: string;
  path: string;
  body?: unknown;
  headers?: Record<string, string>;
};

/** A refused call, with boat's own message (never the key). */
async function refusal(response: Response): Promise<AppError> {
  if (response.status === 401) {
    return new AppError(
      "VM_PROVIDER_REFUSED",
      "machines:errors.vmProviderRefused",
    );
  }
  const parsed = errorSchema.safeParse(await response.json().catch(() => null));
  return parsed.success
    ? new BoatError(response.status, parsed.data.code, parsed.data.message)
    : new BoatError(response.status, "unknown", response.statusText);
}

function caller(options: BoatOptions) {
  const base = options.baseUrl ?? boatBaseUrl;
  return async <T>(request: Request, schema: z.ZodType<T>): Promise<T> => {
    let response: Response;
    try {
      response = await fetch(`${base}${request.path}`, {
        method: request.method,
        headers: {
          authorization: `Bearer ${options.apiKey}`,
          "content-type": "application/json",
          "user-agent": "felis",
          ...request.headers,
        },
        ...(request.body !== undefined && {
          body: JSON.stringify(request.body),
        }),
        // A provider that never answers must not hold the machines after it.
        signal: AbortSignal.timeout(options.requestTimeoutMs ?? 30_000),
      });
    } catch (cause) {
      throw new AppError(
        "VM_PROVIDER_FAILED",
        "machines:errors.vmProviderUnreachable",
        { cause },
      );
    }
    if (!response.ok) throw await refusal(response);
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) {
      throw new AppError(
        "VM_PROVIDER_FAILED",
        "machines:errors.vmProviderUnreachable",
        { cause: parsed.error },
      );
    }
    return parsed.data;
  };
}

/** `host:port` when the sandbox has no public IPv4 of its own, else its IP on 22. */
function sshOf(reply: z.infer<typeof sshKeyReplySchema>): BoatSsh {
  const username = reply.sshUser ?? "user";
  const hostKey = reply.hostKey.trim().split(/\s+/).slice(0, 2).join(" ");
  const endpoint = reply.sshEndpoint
    ? /^(.+):(\d+)$/.exec(reply.sshEndpoint)
    : null;
  if (endpoint?.[1] && endpoint[2]) {
    return { host: endpoint[1], port: Number(endpoint[2]), username, hostKey };
  }
  if (!reply.machineIp) {
    throw new BoatError(200, "no_address", "sshkey gave no address");
  }
  return { host: reply.machineIp, port: 22, username, hostKey };
}

export type BoatClient = ReturnType<typeof boatClient>;

/** boat.dev: plain `fetch`, every answer read by a schema (D-149). */
export function boatClient(options: BoatOptions) {
  const call = caller(options);
  const at = (id: string) => `/sandboxes/${encodeURIComponent(id)}`;
  return {
    /** A sandbox that never stops by itself: felis stops it (D-136). */
    async create(input: {
      name: string;
      size: BoatSize;
      labels: Record<string, string>;
      /** The same key twice never makes a second billable sandbox. */
      idempotencyKey: string;
    }): Promise<{ id: string }> {
      const { sandbox } = await call(
        {
          method: "POST",
          path: "/sandboxes",
          headers: { "idempotency-key": input.idempotencyKey },
          body: {
            name: input.name,
            type: input.size,
            ttlSeconds: null,
            labels: input.labels,
          },
        },
        sandboxReplySchema,
      );
      return { id: sandbox.id };
    },
    async state(
      id: string,
    ): Promise<{ state: BoatState; error: string | null }> {
      const { sandbox } = await call(
        { method: "GET", path: at(id) },
        sandboxReplySchema,
      );
      return { state: sandbox.state, error: sandbox.error ?? null };
    },
    /** Authorizes our key; each resume changes machine, address and host key. */
    async sshKey(id: string, publicKey: string): Promise<BoatSsh> {
      const reply = await call(
        { method: "POST", path: `${at(id)}/sshkey`, body: { key: publicKey } },
        sshKeyReplySchema,
      );
      return sshOf(reply);
    },
    async stop(id: string): Promise<void> {
      await call(
        { method: "POST", path: `${at(id)}/stop`, body: {} },
        anyReply,
      );
    },
    /** Resumes at the given size: boat moves a stopped sandbox between sizes. */
    async resume(id: string, size: BoatSize): Promise<void> {
      await call(
        {
          method: "POST",
          path: `${at(id)}/resume`,
          body: { type: size, ttlSeconds: null },
        },
        anyReply,
      );
    },
    /** Irreversible; a sandbox already gone counts as deleted. */
    async remove(id: string): Promise<void> {
      try {
        await call(
          {
            method: "DELETE",
            path: at(id),
            headers: { "x-ascii-confirm-delete": id },
          },
          anyReply,
        );
      } catch (error) {
        if (error instanceof BoatError && error.status === 404) return;
        throw error;
      }
    },
  };
}
