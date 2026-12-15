import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { type VmSize, z } from "@felis/shared";
import { AppError } from "../../errors.ts";
import {
  type Call,
  caller,
  type DigitaloceanOptions,
} from "./digitalocean-api.ts";
import type {
  VmCreateInput,
  VmProvider,
  VmServer,
  VmStatus,
} from "./provider.ts";

/** The system image felis's cloud-init is written for. */
const systemImage = "ubuntu-24-04-x64";

/** How long a snapshot may take before felis gives up on it. */
const snapshotTimeoutMs = 2 * 60 * 60_000;

const dropletSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  status: z.string(),
  networks: z.object({
    v4: z.array(z.object({ ip_address: z.string(), type: z.string() })),
  }),
});

const dropletReplySchema = z.object({ droplet: dropletSchema });
const dropletsReplySchema = z.object({ droplets: z.array(dropletSchema) });

const sizeSchema = z.object({
  slug: z.string(),
  memory: z.number(),
  vcpus: z.number(),
  disk: z.number(),
  price_monthly: z.number(),
  price_hourly: z.number(),
  regions: z.array(z.string()),
  available: z.boolean(),
});

const sizesReplySchema = z.object({
  sizes: z.array(sizeSchema),
  links: z
    .object({
      pages: z.object({ next: z.string().optional() }).loose().optional(),
    })
    .loose()
    .optional(),
});

const sshKeyReplySchema = z.object({
  ssh_key: z.object({ id: z.number().int(), fingerprint: z.string() }),
});

const actionReplySchema = z.object({
  action: z.object({ id: z.number().int(), status: z.string() }),
});

const snapshotsReplySchema = z.object({
  snapshots: z.array(z.object({ id: z.number().int(), name: z.string() })),
});

function statusOf(droplet: z.infer<typeof dropletSchema>): VmStatus {
  const host =
    droplet.networks.v4.find((net) => net.type === "public")?.ip_address ??
    null;
  if (droplet.status === "active") return { state: "running", host };
  if (droplet.status === "off" || droplet.status === "archive") {
    return { state: "stopped", host };
  }
  return { state: "starting", host };
}

/** A size where it can be created; DigitalOcean gives memory in MB, prices in USD. */
function sizeOf(size: z.infer<typeof sizeSchema>): VmSize {
  return {
    id: size.slug,
    cores: size.vcpus,
    memoryGb: size.memory / 1024,
    diskGb: size.disk,
    arch: "x86_64",
    currency: "USD",
    prices: size.regions.map((region) => ({
      region,
      hourly: size.price_hourly,
      monthly: size.price_monthly,
    })),
  };
}

/** Every size, page by page, that new Droplets can still use. */
async function sizesOf(call: Call): Promise<VmSize[]> {
  const sizes: VmSize[] = [];
  for (let page = 1; ; page += 1) {
    const reply = await call(
      { method: "GET", path: `/sizes?per_page=200&page=${page}` },
      sizesReplySchema,
    );
    for (const size of reply.sizes) {
      if (size.available && size.regions.length > 0) sizes.push(sizeOf(size));
    }
    if (!reply.links?.pages?.next) return sizes;
  }
}

/** The MD5 fingerprint DigitalOcean gives an OpenSSH public line. */
export function md5FingerprintOf(publicLine: string): string {
  const blob = Buffer.from(publicLine.trim().split(/\s+/)[1] ?? "", "base64");
  const hex = createHash("md5").update(blob).digest("hex");
  return hex.match(/../g)?.join(":") ?? hex;
}

/** felis's key on the account: reused when already there, added otherwise. */
async function accountKeyId(call: Call, publicLine: string): Promise<number> {
  const found = await call(
    {
      method: "GET",
      path: `/account/keys/${md5FingerprintOf(publicLine)}`,
      optional: true,
    },
    sshKeyReplySchema,
  );
  if (found) return found.ssh_key.id;
  const { ssh_key } = await call(
    {
      method: "POST",
      path: "/account/keys",
      body: { name: "felis", public_key: publicLine.trim() },
    },
    sshKeyReplySchema,
  );
  return ssh_key.id;
}

async function createDroplet(
  call: Call,
  input: VmCreateInput,
  image: string | number,
): Promise<VmServer> {
  const keyId = await accountKeyId(call, input.sshPublicKey);
  const { droplet } = await call(
    {
      method: "POST",
      path: "/droplets",
      body: {
        name: input.name,
        size: input.size,
        image,
        ...(input.region !== undefined && { region: input.region }),
        ssh_keys: [keyId],
        user_data: input.userData,
        tags: ["managed-by-felis"],
      },
    },
    dropletReplySchema,
  );
  return { externalId: String(droplet.id), host: statusOf(droplet).host };
}

/** Takes a snapshot, waits for its action, then finds the image by its name. */
async function snapshotOf(
  call: Call,
  externalId: string,
  pollMs: number,
): Promise<{ imageId: string }> {
  const name = `felis-${externalId}-${Date.now()}`;
  let { action } = await call(
    {
      method: "POST",
      path: `/droplets/${externalId}/actions`,
      body: { type: "snapshot", name },
    },
    actionReplySchema,
  );
  const deadline = Date.now() + snapshotTimeoutMs;
  while (action.status === "in-progress" && Date.now() < deadline) {
    await sleep(pollMs);
    ({ action } = await call(
      { method: "GET", path: `/actions/${action.id}` },
      actionReplySchema,
    ));
  }
  const { snapshots } = await call(
    { method: "GET", path: `/droplets/${externalId}/snapshots?per_page=200` },
    snapshotsReplySchema,
  );
  const image = snapshots.find((snapshot) => snapshot.name === name);
  if (action.status !== "completed" || !image) {
    throw new AppError(
      "VM_PROVIDER_FAILED",
      "machines:errors.vmProviderFailed",
      { params: { status: 0, detail: `snapshot ${action.status}` } },
    );
  }
  return { imageId: String(image.id) };
}

const anyReply = z.object({}).loose();

/** DigitalOcean: plain `fetch`, every answer read by a schema (D-149). */
export function digitaloceanProvider(options: DigitaloceanOptions): VmProvider {
  const call = caller(options);
  const action = async (externalId: string, type: string) => {
    await call(
      {
        method: "POST",
        path: `/droplets/${externalId}/actions`,
        body: { type },
      },
      actionReplySchema,
    );
  };
  return {
    sizes: () => sizesOf(call),
    create: (input) => createDroplet(call, input, systemImage),
    createFromImage: (input) =>
      createDroplet(call, input, Number(input.imageId)),
    async find(name) {
      const { droplets } = await call(
        {
          method: "GET",
          path: `/droplets?name=${encodeURIComponent(name)}&tag_name=managed-by-felis`,
        },
        dropletsReplySchema,
      );
      const droplet = droplets.find((entry) => entry.name === name);
      return droplet
        ? { externalId: String(droplet.id), host: statusOf(droplet).host }
        : undefined;
    },
    async status(externalId) {
      const { droplet } = await call(
        { method: "GET", path: `/droplets/${externalId}` },
        dropletReplySchema,
      );
      return statusOf(droplet);
    },
    // A graceful shutdown; DigitalOcean still bills a powered-off Droplet.
    stop: (externalId) => action(externalId, "shutdown"),
    resume: (externalId) => action(externalId, "power_on"),
    async remove(externalId) {
      await call(
        { method: "DELETE", path: `/droplets/${externalId}` },
        anyReply,
      );
    },
    snapshot: (externalId) =>
      snapshotOf(call, externalId, options.pollMs ?? 5_000),
    async removeImage(imageId) {
      await call({ method: "DELETE", path: `/snapshots/${imageId}` }, anyReply);
    },
  };
}
