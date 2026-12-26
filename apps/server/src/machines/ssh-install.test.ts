import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Client } from "ssh2";
import { afterEach, expect, test } from "vitest";
import {
  type InstallStep,
  installFelisNode,
  systemdUnit,
} from "./ssh-install.ts";
import { SSH_MAX_OUTPUT_BYTES } from "./ssh-output.ts";
import {
  startTestSshServer,
  type TestSshOptions,
  type TestSshServer,
} from "./ssh-testing.ts";

const run = promisify(execFile);

let server: TestSshServer | undefined;

async function start(options: TestSshOptions = {}): Promise<TestSshServer> {
  server = await startTestSshServer(options);
  return server;
}

afterEach(async () => {
  await server?.close();
  server = undefined;
});

function connect(ssh: TestSshServer): Promise<Client> {
  return new Promise((resolve, reject) => {
    const client = new Client();
    client.on("connect", () => client.setNoDelay(true));
    client.on("ready", () => resolve(client));
    client.on("error", reject);
    client.connect({
      host: "127.0.0.1",
      port: ssh.port,
      username: "dev",
      privateKey: ssh.clientKey,
    });
  });
}

const bundle = Buffer.from("console.log('felis-node');\n");
const token = "token-that-never-leaks";

test("installs felis-node, its token and its user service", async () => {
  const ssh = await start();
  const client = await connect(ssh);
  const steps: InstallStep[] = [];
  try {
    await installFelisNode(
      client,
      { bundle, token, serverPort: 8765 },
      (step) => steps.push(step),
    );
  } finally {
    client.end();
  }

  expect(steps.map((step) => [step.key, step.state])).toEqual([
    ["system", "running"],
    ["system", "done"],
    ["linger", "running"],
    ["linger", "done"],
    ["docker", "running"],
    ["docker", "done"],
    ["node", "running"],
    ["node", "done"],
    ["upload", "running"],
    ["upload", "done"],
    ["service", "running"],
    ["service", "done"],
  ]);
  const binary = ssh.files.get("/home/dev/.felis-node/felis-node.mjs");
  expect(binary?.data).toEqual(bundle);
  const secret = ssh.files.get("/home/dev/.felis-node/token");
  expect(secret?.data.toString()).toBe(token);
  expect(secret?.mode).toBe(0o600);
  const unit = ssh.files
    .get("/home/dev/.config/systemd/user/felis-node.service")
    ?.data.toString();
  expect(unit).toBe(systemdUnit(8765));
  expect(unit).toContain("ws://127.0.0.1:8765/spawner");
  expect(ssh.commands.join("\n")).not.toContain(token);
});

test("stops before uploading when the session is not persistent", async () => {
  const ssh = await start({ linger: false });
  const client = await connect(ssh);
  const steps: InstallStep[] = [];
  try {
    await expect(
      installFelisNode(client, { bundle, token, serverPort: 8765 }, (step) =>
        steps.push(step),
      ),
    ).rejects.toMatchObject({ code: "SSH_INSTALL_FAILED" });
  } finally {
    client.end();
  }

  const failed = steps.find((step) => step.state === "failed");
  expect(failed?.key).toBe("linger");
  expect(failed?.detail).toContain("sudo loginctl enable-linger");
  expect(ssh.files.size).toBe(0);
  expect(ssh.commands.some((command) => command.startsWith("curl "))).toBe(
    false,
  );
});

test("installs nothing when the Node tarball checksum differs", async () => {
  const ssh = await start({ sha256: "0".repeat(64) });
  const client = await connect(ssh);
  const steps: InstallStep[] = [];
  try {
    await expect(
      installFelisNode(client, { bundle, token, serverPort: 8765 }, (step) =>
        steps.push(step),
      ),
    ).rejects.toMatchObject({ code: "SSH_INSTALL_FAILED" });
  } finally {
    client.end();
  }

  const failed = steps.find((step) => step.state === "failed");
  expect(failed?.key).toBe("node");
  expect(ssh.files.size).toBe(0);
  expect(ssh.commands.some((command) => command.startsWith("tar "))).toBe(
    false,
  );
});

test("a command that never ends fails its step at the timeout", async () => {
  const ssh = await start({
    commands: { "uname -m": { output: "x86_64\n", stall: true } },
  });
  const client = await connect(ssh);
  const steps: InstallStep[] = [];
  try {
    await expect(
      installFelisNode(
        client,
        { bundle, token, serverPort: 8765, commandTimeoutMs: 50 },
        (step) => steps.push(step),
      ),
    ).rejects.toMatchObject({ code: "SSH_INSTALL_FAILED" });
  } finally {
    client.end();
  }
  expect(steps.find((step) => step.state === "failed")).toMatchObject({
    key: "system",
    detail: expect.stringContaining("timed out"),
  });
});

test("install output is capped", async () => {
  const huge = `x86_64\n${"a".repeat(SSH_MAX_OUTPUT_BYTES + 50_000)}`;
  const ssh = await start({ commands: { "uname -m": { output: huge } } });
  const client = await connect(ssh);
  const steps: InstallStep[] = [];
  try {
    await expect(
      installFelisNode(client, { bundle, token, serverPort: 8765 }, (step) =>
        steps.push(step),
      ),
    ).rejects.toMatchObject({ code: "SSH_INSTALL_FAILED" });
  } finally {
    client.end();
  }
  const failed = steps.find((step) => step.state === "failed");
  expect(failed?.key).toBe("system");
  expect(failed?.detail?.length).toBe(SSH_MAX_OUTPUT_BYTES);
});

test("the spawner bundles into one file node accepts", async () => {
  const spawner = join(import.meta.dirname, "../../../spawner");
  const directory = await mkdtemp(join(tmpdir(), "felis-node-bundle-"));
  const outfile = join(directory, "felis-node.mjs");
  try {
    await run(
      join(spawner, "node_modules/.bin/esbuild"),
      [
        "src/main.ts",
        "--bundle",
        "--platform=node",
        "--target=node22",
        "--format=esm",
        "--external:cpu-features",
        "--define:__dirname=import.meta.dirname",
        "--define:__filename=import.meta.filename",
        "--banner:js=import{createRequire}from'module';const require=createRequire(import.meta.url);",
        `--outfile=${outfile}`,
      ],
      { cwd: spawner, timeout: 20_000 },
    );
    await run(process.execPath, ["--check", outfile]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
