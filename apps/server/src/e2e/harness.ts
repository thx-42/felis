import { spawn } from "node:child_process";
import { createServer as createNetServer } from "node:net";
import { fileURLToPath } from "node:url";

const mainPath = fileURLToPath(new URL("../main.ts", import.meta.url));
const recoveryPath = fileURLToPath(
  new URL("../admin/recovery-link.ts", import.meta.url),
);

export type FetchServer = {
  request(path: string, init?: RequestInit): Promise<Response>;
};

/** Adapts the global fetch to the tiny server interface of createBrowser. */
export function fetchServer(baseUrl: string): FetchServer {
  return { request: (path, init) => fetch(new URL(path, baseUrl), init) };
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Polls until `check` returns, with a bounded wait and a clear message. */
export async function waitFor<T>(
  check: () => Promise<T>,
  description: string,
  timeoutMs = 8_000,
): Promise<T> {
  const until = Date.now() + timeoutMs;
  let last: unknown;
  while (Date.now() < until) {
    try {
      return await check();
    } catch (error) {
      last = error;
    }
    await sleep(50);
  }
  const detail =
    last instanceof Error ? ` Dernière erreur : ${last.message}` : "";
  throw new Error(`Délai dépassé (${timeoutMs} ms) : ${description}.${detail}`);
}

export async function reservePort(): Promise<number> {
  const probe = createNetServer();
  await new Promise<void>((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const address = probe.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  if (!port) throw new Error("Aucun port libre n’a été trouvé pour le test.");
  return port;
}

export type RunningServer = {
  baseUrl: string;
  origin: string;
  port: number;
  setupLink(): string | undefined;
  logs(): string;
  stop(): Promise<void>;
};

function stopProcess(child: ReturnType<typeof spawn>): Promise<void> {
  if (child.exitCode !== null) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 5_000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill("SIGKILL");
  });
}

function installationLink(output: string): string | undefined {
  return /https?:\/\/[^\s"\\]+\/setup#[A-Za-z0-9_-]+/.exec(output)?.[0];
}

/** Starts the real server in a child process and waits for its health route. */
export async function startServer(input: {
  dataDir: string;
  port?: number;
  expectLink?: boolean;
  env?: NodeJS.ProcessEnv;
}): Promise<RunningServer> {
  const port = input.port ?? (await reservePort());
  const origin = `http://localhost:${port}`;
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [mainPath], {
    env: {
      ...process.env,
      FELIS_DATA_DIR: input.dataDir,
      FELIS_LISTEN: `127.0.0.1:${port}`,
      FELIS_ORIGIN: origin,
      // No test reaches the public MCP registry.
      FELIS_MCP_REGISTRY_URL: "",
      FELIS_RELEASES_URL: "",
      FELIS_RELAY_URL: "",
      ...input.env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (chunk: Buffer) => {
    output += chunk.toString();
  });
  child.stderr.on("data", (chunk: Buffer) => {
    output += chunk.toString();
  });
  try {
    await waitFor(
      async () => {
        const response = await fetch(`${baseUrl}/api/health`);
        await response.text();
        if (!response.ok) throw new Error(`santé ${response.status}`);
        return true;
      },
      `the server answers on ${baseUrl}/api/health`,
      15_000,
    );
  } catch (error) {
    await stopProcess(child);
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${message}\nServer log:\n${output}`);
  }
  const link = installationLink(output);
  if (input.expectLink && !link) {
    await stopProcess(child);
    throw new Error(`Setup link missing from the log:\n${output}`);
  }
  return {
    baseUrl,
    origin,
    port,
    setupLink: () => installationLink(output),
    logs: () => output,
    stop: () => stopProcess(child),
  };
}

async function runProcess(
  file: string,
  env: NodeJS.ProcessEnv,
  timeoutMs: number,
): Promise<{ stdout: string; stderr: string; code: number }> {
  const child = spawn(process.execPath, [file], {
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk: Buffer) => {
    stdout += chunk.toString();
  });
  child.stderr.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
  const code = await new Promise<number>((resolve) => {
    child.once("exit", (value) => resolve(value ?? 1));
  });
  clearTimeout(timer);
  return { stdout, stderr, code };
}

/** Runs the admin recovery-link script against the same data directory. */
export async function runRecoveryLink(input: {
  dataDir: string;
  origin: string;
}): Promise<string> {
  const result = await runProcess(
    recoveryPath,
    {
      ...process.env,
      FELIS_DATA_DIR: input.dataDir,
      FELIS_ORIGIN: input.origin,
    },
    10_000,
  );
  if (result.code !== 0) {
    throw new Error(
      `Le lien de récupération a échoué (${result.code}) :\n${result.stderr || result.stdout}`,
    );
  }
  const token = /#([A-Za-z0-9_-]+)/.exec(result.stdout)?.[1];
  if (!token) {
    throw new Error(`Lien de récupération introuvable :\n${result.stdout}`);
  }
  return token;
}
