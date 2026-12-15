import { z } from "zod";

/** Who calls an app's server, as its code sees them; null for a visitor. */
export const callerSchema = z
  .object({ id: z.string(), name: z.string() })
  .nullable();
export type Caller = z.infer<typeof callerSchema>;

export const backendTaskSchema = z.object({
  id: z.number(),
  /** The app's own database; none to try a server out on an empty one. */
  file: z.string().nullable(),
  server: z.string(),
  migrations: z.array(z.object({ name: z.string(), sql: z.string() })),
  /** Without one, the server is only loaded: does it start? */
  call: z
    .object({ name: z.string(), input: z.string(), user: callerSchema })
    .nullable(),
  /** Nothing is kept of what it wrote: a check, or a thumbnail. */
  dry: z.boolean(),
  /** Override for QuickJS execution deadline, used in tests. */
  codeMs: z.number().positive().optional(),
});
export type BackendTask = z.infer<typeof backendTaskSchema>;

export const backendAnswerSchema = z.object({
  id: z.number(),
  /** JSON text. */
  value: z.string().optional(),
  /** What went wrong, in the words of the app or of SQLite. */
  error: z.string().optional(),
});
export type BackendAnswer = z.infer<typeof backendAnswerSchema>;

export const backendLimits = {
  inputBytes: 256_000,
  outputBytes: 1_000_000,
  memoryBytes: 64_000_000,
  /** Of the app's code; a query that never ends is cut by `killMs`. */
  codeMs: 1_000,
  /** From its arrival, waiting included: no call lasts longer. */
  killMs: 5_000,
  /** Waiting longer than this leaves too little time: the call is refused. */
  waitMs: 3_000,
  queuedCalls: 64,
  queuedCallsPerApp: 16,
  databaseBytes: 50_000_000,
} as const;
