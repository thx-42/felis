import type {
  SpawnerErrorCode,
  SpawnerMessage,
  SpawnerRequest,
} from "@felis/shared";
import { type DockerDriver, DriverError } from "./docker-driver.ts";
import type { GitBridges } from "./git-bridge.ts";
import { type HostBridge, isHostRequest } from "./host-bridge.ts";
import { cancelCommand } from "./running-commands.ts";

type ProcessRequest = Extract<SpawnerRequest, { type: "process.open" }>;
type ScreenRequest = Extract<SpawnerRequest, { type: "screen.open" }>;
type TerminalOpenRequest = Extract<
  SpawnerRequest,
  { type: "project.terminal.open" }
>;
type PortOpenRequest = Extract<SpawnerRequest, { type: "project.port.open" }>;

/** How the spawner joins a live session to the server. */
export type Openers = {
  /** A computer's screen. */
  screen(request: ScreenRequest): Promise<void>;
  process(request: ProcessRequest): Promise<void>;
  terminal(request: TerminalOpenRequest): Promise<void>;
  /** One connection to a port of a project (D-170). */
  port(request: PortOpenRequest): Promise<void>;
};

/** What answers a request: Docker, the live sessions, the Git relays. */
export type Handlers = {
  driver: DockerDriver;
  openers: Openers;
  git: GitBridges;
  /** The Mac app's screen, when this felis-node runs inside the app. */
  host?: HostBridge | undefined;
};

type SessionRequest = Extract<
  SpawnerRequest,
  {
    type:
      | "screen.open"
      | "process.open"
      | "project.terminal.open"
      | "project.terminal.resize"
      | "project.port.open"
      | "project.git.answer";
  }
>;

/** The requests that reach a live session rather than Docker itself. */
async function performSession(handlers: Handlers, request: SessionRequest) {
  const { openers, git } = handlers;
  switch (request.type) {
    case "screen.open":
      await openers.screen(request);
      break;
    case "process.open":
      await openers.process(request);
      break;
    case "project.terminal.open":
      await openers.terminal(request);
      break;
    case "project.port.open":
      await openers.port(request);
      break;
    case "project.terminal.resize":
      await handlers.driver.resizeTerminal(
        request.sessionId,
        request.cols,
        request.rows,
      );
      break;
    case "project.git.answer":
      git.answer(request.projectId, request.askId, request.credential);
      break;
  }
  return {};
}

type ComputerRequest = Extract<SpawnerRequest, { type: `computer.${string}` }>;

/** The agents' computers, as a whole. */
async function performComputer(driver: DockerDriver, request: ComputerRequest) {
  const { computerId } = request;
  switch (request.type) {
    case "computer.start":
      return driver.start(
        computerId,
        request.memoryBytes,
        request.localNetwork,
      );
    case "computer.stop":
      return driver.stop(computerId);
    case "computer.remove":
      return driver.remove(computerId, request.keepFiles);
    case "computer.inspect":
      return driver.inspect(computerId);
    case "computer.sleep":
      await driver.sleep(computerId, request.seats);
      return {};
    case "computer.usage":
      return driver.seatUsage(computerId);
  }
}

/** What one request answers with, from the driver. */
async function perform(handlers: Handlers, request: SpawnerRequest) {
  const { driver, git } = handlers;
  switch (request.type) {
    case "machine.describe":
      return driver.describe();
    case "machine.usage":
      return driver.usage();
    case "instance.describe":
      return driver.instance.describe();
    case "instance.prepare":
      return driver.instance.prepare(request.release);
    case "instance.replace":
      return driver.instance.replace(request.release);
    case "computer.start":
    case "computer.stop":
    case "computer.remove":
    case "computer.inspect":
    case "computer.sleep":
    case "computer.usage":
      return performComputer(driver, request);
    case "project.start": {
      const result = await driver.projects.start(request);
      git.start(request.projectId);
      return result;
    }
    case "project.stop":
      git.stop(request.projectId);
      return driver.projects.stop(request.projectId);
    case "project.inspect":
      return driver.projects.inspect(request.projectId);
    case "project.remove":
      git.stop(request.projectId);
      return driver.projects.remove(request.projectId, request.keepFiles);
    case "project.editor.start":
      return driver.projects.startEditor(request);
    case "exec.cancel":
      cancelCommand(request.target);
      return {};
    case "project.exec":
      return driver.projects.exec(request);
    case "project.file.read":
      return driver.projects.readFile(request);
    case "project.file.write":
      return driver.projects.writeFile(request);
    case "exec":
      return driver.exec(request);
    case "file.read":
      return driver.readFile(request);
    case "file.write":
      return driver.writeFile(request);
    default:
      if (!isHostRequest(request)) return performSession(handlers, request);
      if (handlers.host === undefined) {
        throw new DriverError(
          "BAD_REQUEST",
          "This felis-node does not run inside the Mac app: it has no screen to share.",
        );
      }
      return handlers.host.request(request);
  }
}

function errorOf(error: unknown): { code: SpawnerErrorCode; message: string } {
  if (error instanceof DriverError) {
    return { code: error.code, message: error.message.slice(0, 2000) };
  }
  const detail = error instanceof Error ? error.message : String(error);
  return {
    code: "DOCKER_FAILED",
    message: `Unexpected spawner failure: ${detail}`.slice(0, 2000),
  };
}

/** Answers a request; a failure becomes an error reply, never a throw. */
export async function dispatch(
  handlers: Handlers,
  request: SpawnerRequest,
): Promise<SpawnerMessage> {
  try {
    const result = await perform(handlers, request);
    return { id: request.id, ok: true, result };
  } catch (error) {
    return { id: request.id, ok: false, error: errorOf(error) };
  }
}
