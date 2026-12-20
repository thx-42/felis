import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  type Browser,
  type BrowserContext,
  chromium,
  type Page,
} from "playwright";
import { startFakeRegistry } from "../../mcp/testing/registry-server.ts";
import { type RunningServer, startServer } from "../harness.ts";
import { createFakeProvider, type FakeProvider } from "../provider.ts";

const root = fileURLToPath(new URL("../../../../../", import.meta.url));

/** A host name that is not a secure context, to see the HTTPS warning. */
const fakeCodex = createRequire(import.meta.url).resolve(
  "../../providers/codex/fake-app-server.ts",
);

export const INSECURE_HOST = "felis.test";

export const API_KEY = "sk-browser-never-logged";
export const PASSWORD = "correct horse battery";

export type World = {
  dataDir: string;
  browser: Browser;
  desktop: BrowserContext;
  page: Page;
  fake: FakeProvider;
  server: RunningServer;
  /** Console errors and uncaught exceptions seen by any page. */
  problems: string[];
  logs: string[];
  /** Test servers a step started, closed with the world. */
  cleanups: (() => Promise<void>)[];
  /** `env` is added for this start and the next ones. */
  restart(whileDown?: () => void, env?: Record<string, string>): Promise<void>;
  close(): Promise<void>;
};

export async function watch(
  context: BrowserContext,
  problems: string[],
): Promise<Page> {
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    // HTTP failures and cut event streams are asserted by the steps themselves.
    if (message.text().startsWith("Failed to load resource")) return;
    problems.push(message.text());
  });
  return page;
}

async function buildWeb(outDir: string): Promise<void> {
  await promisify(execFile)(
    "pnpm",
    ["--filter", "@felis/web", "exec", "vite", "build", "--outDir", outDir],
    { cwd: root },
  );
}

/** Model prices as models.dev gives them: a fresh cache, so the server never downloads them. */
async function seedModelPrices(dataDir: string): Promise<void> {
  await mkdir(dataDir, { recursive: true });
  const prices = {
    openai: { models: { "gpt-6.2-sol": { cost: { input: 2, output: 8 } } } },
    demo: { models: { demo: { cost: { input: 1, output: 4 } } } },
  };
  await writeFile(join(dataDir, "models-dev.json"), JSON.stringify(prices));
}

export async function createWorld(): Promise<World> {
  const base = await mkdtemp(join(tmpdir(), "felis-browser-"));
  const dataDir = join(base, "data");
  const webDir = join(base, "web");
  const env: Record<string, string> = {
    FELIS_WEB_DIR: webDir,
    // ChatGPT is played by the fake app-server: no account is used.
    FELIS_CODEX_COMMAND: JSON.stringify([process.execPath, fakeCodex]),
  };
  await Promise.all([buildWeb(webDir), seedModelPrices(dataDir)]);
  const mcpRegistry = await startFakeRegistry();
  const fake = await createFakeProvider();
  env.FELIS_MCP_REGISTRY_URL = mcpRegistry.url;
  const server = await startServer({ dataDir, env, expectLink: true });
  const browser = await chromium.launch({
    args: [`--host-resolver-rules=MAP ${INSECURE_HOST} 127.0.0.1`],
  });
  const desktop = await browser.newContext({
    locale: "fr-FR",
    viewport: { width: 1440, height: 900 },
  });
  const problems: string[] = [];
  const world: World = {
    dataDir,
    browser,
    desktop,
    page: await watch(desktop, problems),
    fake,
    server,
    problems,
    logs: [],
    cleanups: [mcpRegistry.close],
    restart: async (whileDown, more) => {
      Object.assign(env, more);
      world.logs.push(world.server.logs());
      const { port } = world.server;
      await world.server.stop();
      whileDown?.();
      world.server = await startServer({ dataDir, env, port });
    },
    close: async () => {
      await browser.close();
      await fake.close();
      for (const cleanup of world.cleanups) await cleanup();
      await world.server.stop();
      await rm(base, { recursive: true, force: true });
    },
  };
  return world;
}
