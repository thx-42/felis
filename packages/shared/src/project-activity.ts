import { z } from "zod";

/** How far back the machine's curves go. */
export const projectSampleRangeSchema = z.enum(["1h", "24h", "7d"]);

/** One reading of a running project's environment; a figure is null when it could not be read. */
export const projectSampleSchema = z.object({
  at: z.iso.datetime(),
  /** Share of the project's CPUs in use, 0 to 100. */
  cpuPercent: z.number().min(0).max(100).nullable(),
  memoryBytes: z.number().int().nonnegative().nullable(),
  diskUsedBytes: z.number().int().nonnegative().nullable(),
});

export const projectSamplesSchema = z.object({
  samples: z.array(projectSampleSchema),
});

/** What happened in a project on one day (UTC). */
export const projectDaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  messages: z.number().int().nonnegative(),
  turns: z.number().int().nonnegative(),
  tokens: z.number().int().nonnegative(),
  workMs: z.number().int().nonnegative(),
  /** The member whose agent worked longest that day. */
  topMemberId: z.string().nullable(),
  linesAdded: z.number().int().nonnegative(),
  linesRemoved: z.number().int().nonnegative(),
});

/** Who worked on the project, over the whole period. */
export const projectWorkerSchema = z.object({
  memberId: z.string(),
  workMs: z.number().int().nonnegative(),
  turns: z.number().int().nonnegative(),
  messages: z.number().int().nonnegative(),
});

export const projectActivitySchema = z.object({
  days: z.array(projectDaySchema),
  workers: z.array(projectWorkerSchema),
  /** Lines come from Git, read in the running project: false while it is off. */
  linesKnown: z.boolean(),
});

export type ProjectSampleRange = z.infer<typeof projectSampleRangeSchema>;
export type ProjectSample = z.infer<typeof projectSampleSchema>;
export type ProjectDay = z.infer<typeof projectDaySchema>;
export type ProjectWorker = z.infer<typeof projectWorkerSchema>;
export type ProjectActivity = z.infer<typeof projectActivitySchema>;
