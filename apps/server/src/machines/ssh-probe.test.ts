import { afterEach, beforeEach, expect, test } from "vitest";
import { newEd25519Pair } from "./ssh-keys.ts";
import { SSH_MAX_OUTPUT_BYTES } from "./ssh-output.ts";
import {
  exec,
  fingerprintOf,
  openSsh,
  probeSsh,
  type SshTarget,
} from "./ssh-probe.ts";
import { startTestSshServer, type TestSshServer } from "./ssh-testing.ts";

let ssh: TestSshServer;

beforeEach(async () => {
  ssh = await startTestSshServer();
});

afterEach(async () => {
  await ssh.close();
});

function target(overrides: Partial<SshTarget> = {}): SshTarget {
  return {
    host: "127.0.0.1",
    port: ssh.port,
    username: "dev",
    privateKey: ssh.clientKey,
    ...overrides,
  };
}

test("probes the host key, the system and Docker", async () => {
  const probe = await probeSsh(target());

  expect(probe).toEqual({
    fingerprint: fingerprintOf(ssh.hostKey),
    os: "Ubuntu 24.04.1 LTS",
    arch: "x86_64",
    docker: "27.3.1",
  });
});

test("a client key the server refuses is unreachable", async () => {
  const otherKey = newEd25519Pair();

  await expect(
    probeSsh(target({ privateKey: otherKey.private })),
  ).rejects.toMatchObject({ code: "SSH_UNREACHABLE" });
});

test("a different confirmed fingerprint is refused as changed", async () => {
  await expect(
    probeSsh(target(), {
      expectFingerprint: fingerprintOf(Buffer.from("another host key")),
    }),
  ).rejects.toMatchObject({ code: "SSH_HOST_CHANGED" });
});

test("a command's output is capped at one megabyte", async () => {
  await ssh.close();
  const huge = "x".repeat(SSH_MAX_OUTPUT_BYTES + 50_000);
  ssh = await startTestSshServer({
    commands: { "uname -m": { output: huge } },
  });
  const { client } = await openSsh(target());
  try {
    const result = await exec(client, "uname -m");
    expect(Buffer.byteLength(result.stdout, "utf8")).toBe(SSH_MAX_OUTPUT_BYTES);
  } finally {
    client.end();
  }
});

test("a command that never ends is stopped at its timeout", async () => {
  await ssh.close();
  ssh = await startTestSshServer({
    commands: { "uname -m": { output: "partial", stall: true } },
  });
  const { client } = await openSsh(target());
  try {
    const started = Date.now();
    await expect(
      exec(client, "uname -m", { timeoutMs: 50 }),
    ).rejects.toMatchObject({ code: "SSH_UNREACHABLE" });
    expect(Date.now() - started).toBeLessThan(2_000);
  } finally {
    client.end();
  }
});
