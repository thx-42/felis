// Starts the server's archive as the app does, with the app's own Node, unpacked away
// from the repository: inside it, a module left out would be found higher up.
// Usage: node scripts/check-server.ts <felis.app> <felis-server-mac-….tar.gz>
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const [bundle, archive] = process.argv.slice(2);
const linux = process.platform === "linux";
if (bundle === undefined || (!linux && archive === undefined)) {
  throw new Error("Give the built app, then the server's archive.");
}
const root = mkdtempSync(join(tmpdir(), "felis-check-"));
if (archive) execFileSync("tar", ["-xzf", archive, "-C", root]);
const runtime = linux ? join(resolve(bundle), "resources", "server") : root;
const address = "127.0.0.1:18799";
let output = "";
const server = spawn(
  linux
    ? join(resolve(bundle), "felis")
    : join(resolve(bundle), "Contents", "MacOS", "Felis"),
  [join(runtime, "apps", "server", "src", "main.ts")],
  {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      FELIS_LISTEN: address,
      FELIS_ORIGIN: `http://${address}`,
      FELIS_DATA_DIR: join(root, "data"),
      FELIS_WEB_DIR: join(runtime, "apps", "web", "dist"),
      FELIS_MCP_REGISTRY_URL: "",
      FELIS_RELEASES_URL: "",
      FELIS_RELAY_URL: "",
    },
  },
);
for (const pipe of [server.stdout, server.stderr]) {
  pipe.on("data", (chunk: Buffer) => {
    output += chunk.toString();
  });
}

async function answers(): Promise<boolean> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) return false;
    const health = await fetch(`http://${address}/api/health`).catch(
      () => undefined,
    );
    if (health?.ok) return (await fetch(`http://${address}/`)).ok;
    await new Promise((done) => setTimeout(done, 500));
  }
  return false;
}

const works = await answers();
server.kill("SIGKILL");
rmSync(root, { recursive: true, force: true });
if (!works) {
  process.stderr.write(`The packed server does not start:\n${output}\n`);
  process.exit(1);
}
process.stdout.write("the packed server starts\n");
