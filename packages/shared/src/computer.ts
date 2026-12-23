import { z } from "zod";
import { computerSeatSchema } from "./computer-seat.ts";
import { hostInputSchema, hostSessionId } from "./host-screen.ts";
import { localeSchema } from "./locale.ts";
import { signedManifestSchema } from "./update.ts";
import { uploadMaxBytes } from "./upload.ts";

/** Where a computer stands, as Docker sees it. */
export const computerStateSchema = z.enum([
  "absent",
  "stopped",
  "running",
  "error",
]);

/** The port of a project's editor, on its loopback; never offered as a preview (D-171). */
export const EDITOR_PORT = 13_337;

const computerId = z.string().min(1).max(64);
const projectId = z.string().min(1).max(64);
const requestId = z.string().min(1).max(64);

/** A file path inside the computer; relative paths start at the home folder. */
const computerPath = z.string().min(1).max(4096);

/** A file path inside a project's environment; relative paths start at /workspace. */
const workspacePath = z.string().min(1).max(4096);

function requestOf<T extends string, S extends z.ZodRawShape>(
  type: T,
  shape: S,
) {
  return z.strictObject({ id: requestId, type: z.literal(type), ...shape });
}

/** What the server asks the spawner, the only process that talks to Docker. */
export const spawnerRequestSchema = z.discriminatedUnion("type", [
  /** What this machine has: OS, architecture, resources, Docker and gVisor. */
  requestOf("machine.describe", {}),
  /** What this machine uses now, sampled every 15 s. */
  requestOf("machine.usage", {}),
  /** Whether felis's own containers can be replaced by a later version (D-237). */
  requestOf("instance.describe", {}),
  /** Downloads a version's images; the spawner checks our signature itself. */
  requestOf("instance.prepare", {
    release: signedManifestSchema,
    timeoutMs: z.number().int().positive(),
  }),
  /** Replaces felis and this spawner by that version: both stop soon after. */
  requestOf("instance.replace", { release: signedManifestSchema }),
  /** Creates the computer if needed and starts it, with this much memory at most. */
  requestOf("computer.start", {
    computerId,
    memoryBytes: z.number().int().min(268_435_456),
    /** It may reach the local network; cut by default (D-396). */
    localNetwork: z.boolean().default(false),
  }),
  requestOf("computer.stop", { computerId }),
  /** Deletes the container; its files too unless `keepFiles`. */
  requestOf("computer.remove", { computerId, keepFiles: z.boolean() }),
  requestOf("computer.inspect", { computerId }),
  /** Ends everything that runs at these seats; their files stay. */
  requestOf("computer.sleep", {
    computerId,
    seats: z.array(z.number().int().positive()).min(1).max(100),
  }),
  /** What each seat of a running computer takes now. */
  requestOf("computer.usage", { computerId }),
  /** Creates the project's environment if needed and starts it. */
  requestOf("project.start", {
    projectId,
    image: z.string().min(1).max(200),
    cpus: z.number().min(0.25).max(64),
    memoryBytes: z.number().int().min(268_435_456),
    pids: z.number().int().min(64).max(65_536).default(4096),
    gvisor: z.boolean(),
    /** The project may reach the local network; cut by default (D-137, D-156). */
    localNetwork: z.boolean().default(false),
    /**
     * The project's variables, resolved for the person who starts it (D-155).
     * Absent: the container keeps the environment it has.
     */
    env: z
      .record(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/), z.string())
      .optional(),
  }),
  requestOf("project.stop", { projectId }),
  requestOf("project.inspect", { projectId }),
  /** Deletes the container; its volumes and network too unless `keepFiles`. */
  requestOf("project.remove", { projectId, keepFiles: z.boolean() }),
  /** Runs a command in the project's environment, as `dev`, from /workspace. */
  /** Starts the project's editor, code-server, on its loopback (D-171). */
  requestOf("project.editor.start", { projectId, locale: localeSchema }),
  /** Kills the command of an earlier `exec` or `project.exec`, if still running. */
  requestOf("exec.cancel", { target: requestId }),
  requestOf("project.exec", {
    projectId,
    command: z.string().min(1).max(20_000),
    cwd: workspacePath.optional(),
    timeoutMs: z.number().int().min(1000).max(600_000),
  }),
  requestOf("project.file.read", {
    projectId,
    path: workspacePath,
    maxBytes: z.number().int().min(1).max(1_000_000),
  }),
  requestOf("project.file.write", {
    projectId,
    path: workspacePath,
    content: z.string().max(1_000_000),
  }),
  /**
   * Opens an interactive terminal as `dev` in the project's environment; the
   * spawner joins it to the server's process relay for this session.
   */
  requestOf("project.terminal.open", {
    projectId,
    sessionId: z.string().min(1),
    cols: z.number().int().min(10).max(500),
    rows: z.number().int().min(5).max(200),
  }),
  /** Changes the size of an open terminal. */
  /**
   * The answer to a Git credential the container asked for (D-154): the
   * credential once a human allowed it, or null when refused or impossible.
   */
  requestOf("project.git.answer", {
    projectId,
    askId: requestId,
    credential: z
      .strictObject({
        username: z.string().min(1).max(256),
        password: z.string().min(1).max(4096),
      })
      .nullable(),
  }),
  requestOf("project.terminal.resize", {
    projectId,
    sessionId: z.string().min(1),
    cols: z.number().int().min(10).max(500),
    rows: z.number().int().min(5).max(200),
  }),
  requestOf("exec", {
    computerId,
    seat: computerSeatSchema,
    command: z.string().min(1).max(20_000),
    cwd: computerPath.optional(),
    timeoutMs: z.number().int().min(1000).max(600_000),
  }),
  requestOf("file.read", {
    encoding: z.literal("base64").optional(),
    computerId,
    seat: computerSeatSchema,
    path: computerPath,
    maxBytes: z.number().int().min(1).max(uploadMaxBytes),
  }).refine((file) => file.encoding === "base64" || file.maxBytes <= 1_000_000),
  requestOf("file.write", {
    computerId,
    seat: computerSeatSchema,
    path: computerPath,
    content: z.string().max(1_000_000),
  }),
  /** The spawner opens a socket to the server's screen relay for this session. */
  requestOf("screen.open", {
    computerId,
    seat: computerSeatSchema,
    sessionId: z.string().min(1),
  }),
  /**
   * Opens one TCP connection to a port inside a running project (D-170): the
   * spawner relays it to the server's screen relay for this session.
   */
  requestOf("project.port.open", {
    projectId,
    port: z.number().int().min(1).max(65_535),
    sessionId: z.string().min(1),
  }),
  /**
   * The Mac app's screen (D-198): the person at the Mac grants it per session,
   * for one app or the whole screen. Only a felis-node run by the app has it.
   */
  requestOf("host.session.open", {
    sessionId: hostSessionId,
    agent: z.string().min(1).max(100),
    workspace: z.string().min(1).max(100),
    title: z.string().max(200),
    goal: z.string().min(1).max(500),
    /** The person has two minutes to answer at the Mac. */
    timeoutMs: z.number().int().positive(),
  }),
  requestOf("host.session.close", { sessionId: hostSessionId }),
  requestOf("host.screenshot", { sessionId: hostSessionId }),
  requestOf("host.input", { sessionId: hostSessionId, input: hostInputSchema }),
  /**
   * Starts a process as the seat's MCP user; the spawner opens a socket to the
   * server for its standard input and output.
   */
  requestOf("process.open", {
    computerId,
    seat: computerSeatSchema,
    /** It shows something: the seat's desktop is started first. */
    desktop: z.boolean(),
    sessionId: z.string().min(1),
    command: z.array(z.string().min(1).max(2000)).min(1).max(64),
    env: z
      .record(
        z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/),
        z.string().max(8000),
      )
      .default({}),
  }),
]);

export const spawnerErrorCodeSchema = z.enum([
  "BAD_REQUEST",
  "NOT_FOUND",
  "DOCKER_FAILED",
  "TIMEOUT",
  /** The person refused or stopped the screen session (D-198). */
  "REFUSED",
]);

/** What the spawner sends: replies to requests, and events of its own. */
export const spawnerMessageSchema = z.union([
  z.strictObject({ id: requestId, ok: z.literal(true), result: z.unknown() }),
  z.strictObject({
    id: requestId,
    ok: z.literal(false),
    error: z.object({
      code: spawnerErrorCodeSchema,
      message: z.string().max(2000),
    }),
  }),
  z.strictObject({
    type: z.literal("hello"),
    version: z.literal(1),
    computers: z.array(z.object({ computerId, state: computerStateSchema })),
    /** This felis-node runs inside the Mac app and can reach its screen (D-198). */
    host: z.boolean().optional(),
  }),
  /** Git in a project's container needs a credential: a human must allow it (D-154). */
  z.strictObject({
    type: z.literal("git.credential.ask"),
    askId: requestId,
    projectId,
    protocol: z.string().min(1).max(16),
    host: z.string().min(1).max(253),
    path: z.string().max(1024).optional(),
    /** The Git command that asked, as `ps` shows it, such as `git push`. */
    command: z.string().max(300),
  }),
  z.strictObject({
    type: z.literal("computer.state"),
    computerId,
    state: computerStateSchema,
  }),
]);

export type ComputerState = z.infer<typeof computerStateSchema>;
export type SpawnerRequest = z.infer<typeof spawnerRequestSchema>;
export type SpawnerMessage = z.infer<typeof spawnerMessageSchema>;
export type GitCredentialAsk = Extract<
  SpawnerMessage,
  { type: "git.credential.ask" }
>;
export type SpawnerErrorCode = z.infer<typeof spawnerErrorCodeSchema>;
