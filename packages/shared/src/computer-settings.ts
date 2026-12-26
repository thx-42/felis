import { z } from "zod";
import { computerStateSchema } from "./computer.ts";

/** What a computer may take of its machine's memory, in MiB. */
export const computerMemories = [1024, 2048, 4096, 8192] as const;
/** Minutes without use before an agent falls asleep; null is never. */
export const computerNaps = [5, 15, 60, null] as const;

/** Left to the computer itself, and what one agent's browser takes (D-242). */
const RESERVED_MB = 256;
const BROWSER_MB = 330;

/** How many agents may work in a computer at once. */
export function computerPlaces(memoryMb: number): number {
  return Math.max(1, Math.floor((memoryMb - RESERVED_MB) / BROWSER_MB));
}

/** One agent in one computer. */
export const computerAgentSchema = z.object({
  agentId: z.string(),
  /** `waiting`: every place is taken, it is in line for one. */
  state: z.enum(["asleep", "awake", "working", "waiting"]),
  /** What it has open, while it is not asleep. */
  activity: z.enum(["browser", "terminal"]).nullable(),
  /** Null when awake, or when it never came. */
  asleepSince: z.number().nullable(),
  /** A human holds its screen: its actions wait. */
  takenOver: z.boolean(),
});

/** An agent's right to the computers, as its page shows it. */
export const computerStatusSchema = z.object({
  /** False when no spawner is configured on this instance. */
  available: z.boolean(),
  enabled: z.boolean(),
  access: z.enum(["full", "ask"]),
  /** The computer whose screen is the agent's: only one it may use. */
  computerId: z.string().nullable(),
  /** Where that computer is: the agent's home, or a workspace it represents its owner in. */
  workspaceId: z.string(),
  /** Every computer of its workspace, and whether it may use it. */
  computers: z.array(
    z.object({
      id: z.string(),
      name: z.string().nullable(),
      number: z.number().int().positive(),
      allowed: z.boolean(),
    }),
  ),
  /** How it is in `computerId`; null without one. */
  seat: computerAgentSchema.nullable(),
});

/** Power zone: only a human changes it, from the agent's page. */
export const computerSettingsSchema = z.strictObject({
  enabled: z.boolean(),
  access: z.enum(["full", "ask"]),
});

/** Power zone: whether one agent may use one computer. */
export const computerRightSchema = z.strictObject({ allowed: z.boolean() });

/** On one agent's place in a computer. */
export const computerControlSchema = z.strictObject({
  action: z.enum(["wake", "sleep", "take", "give"]),
});

/** One computer of the workspace, shared by its agents. */
export const workspaceComputerSchema = z.object({
  id: z.string(),
  /** Null: the screen names it « Computer <number> ». */
  name: z.string().nullable(),
  number: z.number().int().positive(),
  state: computerStateSchema,
  asleepSince: z.number().nullable(),
  memoryMb: z.number().int().positive(),
  sleepAfterMinutes: z.number().int().positive().nullable(),
  /** Whether it reaches the devices of the local network (D-396). */
  localNetwork: z.boolean(),
  /** The agents a human allowed to use it. */
  agents: z.array(computerAgentSchema),
});

export const computerListSchema = z.object({
  available: z.boolean(),
  computers: z.array(workspaceComputerSchema),
});

/** Power zone: a computer as a human sets it, when added or later. */
export const computerConfigSchema = z.strictObject({
  name: z.string().trim().min(1).max(60).nullable(),
  memoryMb: z.literal(computerMemories),
  sleepAfterMinutes: z.literal(computerNaps),
  localNetwork: z.boolean(),
  agentIds: z.array(z.string()).max(500),
});

/** What one agent did in the workspace's computers on one day. */
export const computerUsageDaySchema = z.object({
  agentId: z.string(),
  /** In the workspace's time zone, such as 2026-12-14. */
  day: z.string(),
  /** Time it spent working there, and the part with its browser open. */
  activeMs: z.number().int().nonnegative(),
  browserMs: z.number().int().nonnegative(),
  /** Processor time. */
  cpuMs: z.number().int().nonnegative(),
  /** Time it had something running, and the memory that took on average. */
  awakeMs: z.number().int().nonnegative(),
  memoryBytes: z.number().int().nonnegative(),
});

export const computerUsageSchema = z.object({
  /** The last 28 days, oldest first; the last one is today. */
  days: z.array(z.string()),
  entries: z.array(computerUsageDaySchema),
});

export type ComputerAgent = z.infer<typeof computerAgentSchema>;
export type WorkspaceComputer = z.infer<typeof workspaceComputerSchema>;
export type ComputerList = z.infer<typeof computerListSchema>;
export type ComputerStatus = z.infer<typeof computerStatusSchema>;
export type ComputerSettings = z.infer<typeof computerSettingsSchema>;
export type ComputerControlInput = z.infer<typeof computerControlSchema>;
export type ComputerConfig = z.infer<typeof computerConfigSchema>;
export type ComputerUsage = z.infer<typeof computerUsageSchema>;
