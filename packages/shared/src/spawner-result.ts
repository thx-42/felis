import { z } from "zod";
import { computerStateSchema, type SpawnerRequest } from "./computer.ts";
import { seatUsageSchema } from "./computer-seat.ts";
import { editorStartResult } from "./project-editor.ts";
import { updatableSchema } from "./update.ts";

const stateResult = z.object({ state: computerStateSchema });

const execResult = z.object({
  exitCode: z.number().int(),
  stdout: z.string(),
  stderr: z.string(),
  /** Output past the limit was dropped. */
  truncated: z.boolean(),
  timedOut: z.boolean(),
  durationMs: z.number().int().nonnegative(),
});

const fileReadResult = z.object({
  content: z.string(),
  truncated: z.boolean(),
});
const fileWriteResult = z.object({ bytes: z.number().int().nonnegative() });

/** The result each request type answers with. */
export const spawnerResultSchemas = {
  "machine.describe": z.object({
    os: z.string(),
    arch: z.string(),
    cpus: z.number().int().positive(),
    memoryBytes: z.number().int().nonnegative(),
    diskBytes: z.number().int().nonnegative(),
    dockerVersion: z.string(),
    /** The `runsc` runtime is declared by Docker. */
    gvisor: z.boolean(),
    /** The rules cutting projects from the local network hold on this machine (D-156). */
    lanIsolated: z.boolean().default(false),
    /** container = Docker; folder = a folder of the computer itself (D-174). */
    isolation: z.enum(["container", "folder"]).default("container"),
  }),
  "machine.usage": z.object({
    cpuPercent: z.number().min(0).max(100),
    memoryUsedBytes: z.number().int().nonnegative(),
    diskUsedBytes: z.number().int().nonnegative(),
  }),
  "instance.describe": z.object({ updatable: updatableSchema }),
  "instance.prepare": z.object({}),
  "instance.replace": z.object({}),
  "computer.start": stateResult,
  "computer.stop": stateResult,
  "computer.remove": stateResult,
  "computer.inspect": stateResult.extend({
    memoryBytes: z.number().int().nonnegative().optional(),
  }),
  "computer.sleep": z.object({}),
  "computer.usage": z.object({ seats: z.array(seatUsageSchema) }),
  "project.start": stateResult,
  "project.stop": stateResult,
  "project.remove": stateResult,
  "project.inspect": stateResult.extend({
    memoryBytes: z.number().int().nonnegative().optional(),
  }),
  "project.editor.start": editorStartResult,
  "project.exec": execResult,
  "exec.cancel": z.object({}),
  "project.file.read": fileReadResult,
  "project.file.write": fileWriteResult,
  "project.terminal.open": z.object({}),
  "project.terminal.resize": z.object({}),
  "project.git.answer": z.object({}),
  exec: execResult,
  "file.read": fileReadResult,
  "file.write": fileWriteResult,
  "screen.open": z.object({}),
  "project.port.open": z.object({}),
  "process.open": z.object({}),
  "host.session.open": z.object({
    granted: z.boolean(),
    /** The app the person allowed, or null for the whole screen. */
    app: z.string().nullable(),
  }),
  "host.session.close": z.object({}),
  "host.screenshot": z.object({
    png: z.string(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
  }),
  "host.input": z.object({}),
} satisfies Record<SpawnerRequest["type"], z.ZodType>;

export type SpawnerResult<T extends SpawnerRequest["type"]> = z.infer<
  (typeof spawnerResultSchemas)[T]
>;
