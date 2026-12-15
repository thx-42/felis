import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, test } from "vitest";
import { hetznerProvider } from "./hetzner.ts";
import { type FakeHetzner, startFakeHetzner } from "./hetzner-testing.ts";

const token = "hz-test-token";
let fake: FakeHetzner;

beforeEach(async () => {
  fake = await startFakeHetzner({ token });
});

afterEach(async () => {
  await fake.close();
});

const input = {
  name: "felis-build-a1b2c3",
  size: "cpx22",
  region: "fsn1",
  sshPublicKey: "ssh-ed25519 AAAA felis",
  hostKey: "ssh-ed25519 BBBB",
  userData: "#cloud-config\n",
};

test("sizes come from every page, priced where they can still be created", async () => {
  const sizes = await hetznerProvider({
    apiKey: token,
    baseUrl: fake.url,
  }).sizes();

  expect(sizes).toEqual([
    {
      id: "cpx22",
      cores: 2,
      memoryGb: 4,
      diskGb: 80,
      arch: "x86_64",
      currency: "EUR",
      prices: [{ region: "fsn1", hourly: 0.0119, monthly: 7.49 }],
    },
    expect.objectContaining({ id: "cax21", arch: "aarch64" }),
  ]);
});

test("a server is created with our user data, then runs with its address", async () => {
  const hetzner = hetznerProvider({ apiKey: token, baseUrl: fake.url });

  const server = await hetzner.create(input);
  const first = await hetzner.status(server.externalId);
  const second = await hetzner.status(server.externalId);

  expect(fake.created[0]).toMatchObject({
    name: input.name,
    server_type: "cpx22",
    image: "ubuntu-24.04",
    location: "fsn1",
    user_data: "#cloud-config\n",
  });
  expect(server.host).toBe("127.0.0.1");
  expect(first.state).toBe("starting");
  expect(second).toEqual({ state: "running", host: "127.0.0.1" });
});

test("stop, resume, snapshot, recreate from the image and remove", async () => {
  const hetzner = hetznerProvider({
    apiKey: token,
    baseUrl: fake.url,
    pollMs: 10,
  });
  const { externalId } = await hetzner.create(input);

  await hetzner.stop(externalId);
  expect((await hetzner.status(externalId)).state).toBe("stopped");
  await hetzner.resume(externalId);
  expect((await hetzner.status(externalId)).state).toBe("running");
  const { imageId } = await hetzner.snapshot(externalId);
  await hetzner.remove(externalId);
  await hetzner.createFromImage({ ...input, imageId });
  await hetzner.removeImage(imageId);

  expect(fake.servers.has(Number(externalId))).toBe(false);
  expect(fake.created[1]).toMatchObject({ image: imageId });
  expect(fake.calls.map((call) => `${call.method} ${call.path}`)).toContain(
    `POST /v1/servers/${externalId}/actions/create_image`,
  );
  expect(fake.calls.map((call) => call.path)).toContain(
    `/v1/images/${imageId}`,
  );
});

test("a refused token and a refused request are told apart", async () => {
  const refused = hetznerProvider({ apiKey: "wrong", baseUrl: fake.url });
  const hetzner = hetznerProvider({ apiKey: token, baseUrl: fake.url });

  await expect(refused.sizes()).rejects.toMatchObject({
    code: "VM_PROVIDER_REFUSED",
  });
  await expect(
    hetzner.create({ ...input, size: "unknown" }),
  ).rejects.toMatchObject({
    code: "VM_PROVIDER_FAILED",
    message: expect.stringContaining("server type unknown not found"),
  });
});

test("a snapshot action that never ends is given up at its deadline", async () => {
  const stuck = await startFakeHetzner({ token, stuckSnapshot: true });
  try {
    const hetzner = hetznerProvider({
      apiKey: token,
      baseUrl: stuck.url,
      pollMs: 5,
      snapshotTimeoutMs: 50,
    });
    const { externalId } = await hetzner.create(input);
    const started = Date.now();
    await expect(hetzner.snapshot(externalId)).rejects.toMatchObject({
      code: "VM_PROVIDER_FAILED",
      message: expect.stringContaining("snapshot timeout"),
    });
    expect(Date.now() - started).toBeLessThan(2_000);
  } finally {
    await stuck.close();
  }
});

test("a provider that never answers is given up after the call's limit", async () => {
  // Takes the connection, answers nothing.
  const silent = createServer(() => undefined);
  await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", resolve));
  const { port } = silent.address() as AddressInfo;
  const hetzner = hetznerProvider({
    apiKey: token,
    baseUrl: `http://127.0.0.1:${port}/v1`,
    requestTimeoutMs: 100,
  });
  const started = Date.now();
  await expect(hetzner.status("1")).rejects.toMatchObject({
    code: "VM_PROVIDER_FAILED",
  });
  expect(Date.now() - started).toBeLessThan(5_000);
  silent.closeAllConnections();
  await new Promise<void>((resolve) => silent.close(() => resolve()));
});
