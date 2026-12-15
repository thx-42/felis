import { setTimeout as sleep } from "node:timers/promises";
import { type VmSize, z } from "@felis/shared";
import { AppError } from "../../errors.ts";
import { type Call, caller, type HetznerOptions } from "./hetzner-api.ts";
import type {
  VmCreateInput,
  VmProvider,
  VmServer,
  VmStatus,
} from "./provider.ts";

/** The system image felis's cloud-init is written for. */
const systemImage = "ubuntu-24.04";

/** How long a snapshot may take before felis gives up on it. */
const snapshotTimeoutMs = 2 * 60 * 60_000;

const serverSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  status: z.string(),
  public_net: z.object({
    ipv4: z.object({ ip: z.string() }).nullable(),
  }),
});

const serversReplySchema = z.object({ servers: z.array(serverSchema) });

const serverReplySchema = z.object({ server: serverSchema });

const amountSchema = z.object({ gross: z.string() });

const serverTypeSchema = z.object({
  name: z.string(),
  cores: z.number(),
  memory: z.number(),
  disk: z.number(),
  architecture: z.enum(["x86", "arm"]),
  prices: z.array(
    z.object({
      location: z.string(),
      price_hourly: amountSchema,
      price_monthly: amountSchema,
    }),
  ),
  locations: z.array(
    z.object({
      name: z.string(),
      available: z.boolean().optional(),
      deprecation: z.object({}).loose().nullable(),
    }),
  ),
});

const serverTypesSchema = z.object({
  server_types: z.array(serverTypeSchema),
  meta: z.object({
    pagination: z.object({ next_page: z.number().int().nullable() }),
  }),
});

const pricingSchema = z.object({
  pricing: z.object({ currency: z.string() }),
});

const actionSchema = z.object({
  id: z.number().int(),
  status: z.enum(["running", "success", "error"]),
});

const imageReplySchema = z.object({
  image: z.object({ id: z.number().int() }),
  action: actionSchema,
});

const actionReplySchema = z.object({ action: actionSchema });

function statusOf(server: z.infer<typeof serverSchema>): VmStatus {
  const host = server.public_net.ipv4?.ip ?? null;
  if (server.status === "running") return { state: "running", host };
  if (server.status === "off" || server.status === "stopping") {
    return { state: "stopped", host };
  }
  return { state: "starting", host };
}

/** A server type, priced only where it can still be created. */
function sizeOf(
  type: z.infer<typeof serverTypeSchema>,
  currency: string,
): VmSize {
  const open = new Set(
    type.locations
      .filter((place) => place.available !== false && !place.deprecation)
      .map((place) => place.name),
  );
  return {
    id: type.name,
    cores: type.cores,
    memoryGb: type.memory,
    diskGb: type.disk,
    arch: type.architecture === "arm" ? "aarch64" : "x86_64",
    currency,
    prices: type.prices
      .filter((price) => open.has(price.location))
      .map((price) => ({
        region: price.location,
        hourly: Number(price.price_hourly.gross),
        monthly: Number(price.price_monthly.gross),
      })),
  };
}

async function createServer(
  call: Call,
  input: VmCreateInput,
  image: string,
): Promise<VmServer> {
  const { server } = await call(
    {
      method: "POST",
      path: "/servers",
      body: {
        name: input.name,
        server_type: input.size,
        image,
        ...(input.region !== undefined && { location: input.region }),
        user_data: input.userData,
        labels: { "managed-by": "felis" },
      },
    },
    serverReplySchema,
  );
  return { externalId: String(server.id), host: statusOf(server).host };
}

/** Every server type, page by page, in the account's currency. */
async function sizesOf(call: Call): Promise<VmSize[]> {
  const { pricing } = await call(
    { method: "GET", path: "/pricing" },
    pricingSchema,
  );
  const sizes: VmSize[] = [];
  let page: number | null = 1;
  while (page !== null) {
    const reply: z.infer<typeof serverTypesSchema> = await call(
      { method: "GET", path: `/server_types?per_page=50&page=${page}` },
      serverTypesSchema,
    );
    for (const type of reply.server_types) {
      const size = sizeOf(type, pricing.currency);
      if (size.prices.length > 0) sizes.push(size);
    }
    page = reply.meta.pagination.next_page;
  }
  return sizes;
}

const anyReply = z.object({}).loose();

/**
 * Takes a snapshot and waits for it: the server is locked until it is made,
 * and deleting it before would lose the disk.
 */
async function snapshotOf(
  call: Call,
  externalId: string,
  pollMs: number,
  timeoutMs: number,
): Promise<{ imageId: string }> {
  const reply = await call(
    {
      method: "POST",
      path: `/servers/${externalId}/actions/create_image`,
      body: { type: "snapshot", description: "felis" },
    },
    imageReplySchema,
  );
  const deadline = Date.now() + timeoutMs;
  let { action } = reply;
  while (action.status === "running" && Date.now() < deadline) {
    await sleep(pollMs);
    ({ action } = await call(
      { method: "GET", path: `/actions/${action.id}` },
      actionReplySchema,
    ));
  }
  if (action.status !== "success") {
    const detail =
      action.status === "running" ? "snapshot timeout" : "snapshot error";
    throw new AppError(
      "VM_PROVIDER_FAILED",
      "machines:errors.vmProviderFailed",
      { params: { status: 0, detail } },
    );
  }
  return { imageId: String(reply.image.id) };
}

/** Hetzner Cloud: plain `fetch`, every answer read by a schema (D-149). */
export function hetznerProvider(options: HetznerOptions): VmProvider {
  const call = caller(options);
  const action = async (externalId: string, name: string) => {
    await call(
      { method: "POST", path: `/servers/${externalId}/actions/${name}` },
      anyReply,
    );
  };
  return {
    sizes: () => sizesOf(call),
    create: (input) => createServer(call, input, systemImage),
    createFromImage: (input) => createServer(call, input, input.imageId),
    async find(name) {
      const { servers } = await call(
        { method: "GET", path: `/servers?name=${encodeURIComponent(name)}` },
        serversReplySchema,
      );
      const server = servers.find((entry) => entry.name === name);
      return server
        ? { externalId: String(server.id), host: statusOf(server).host }
        : undefined;
    },
    async status(externalId) {
      const { server } = await call(
        { method: "GET", path: `/servers/${externalId}` },
        serverReplySchema,
      );
      return statusOf(server);
    },
    // A graceful ACPI shutdown; Hetzner still bills a stopped server.
    stop: (externalId) => action(externalId, "shutdown"),
    resume: (externalId) => action(externalId, "poweron"),
    async remove(externalId) {
      await call(
        { method: "DELETE", path: `/servers/${externalId}` },
        anyReply,
      );
    },
    snapshot: (externalId) =>
      snapshotOf(
        call,
        externalId,
        options.pollMs ?? 5_000,
        options.snapshotTimeoutMs ?? snapshotTimeoutMs,
      ),
    async removeImage(imageId) {
      await call({ method: "DELETE", path: `/images/${imageId}` }, anyReply);
    },
  };
}
