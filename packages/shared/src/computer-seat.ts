import { z } from "zod";

/** An agent's place in a computer: its own users, files and desktop (D-242). */
export const computerSeatSchema = z.strictObject({
  /** Never reused in a computer: it decides the seat's users and folders. */
  number: z.number().int().min(1).max(10_000),
  /** The user name its terminal shows. */
  name: z.string().regex(/^[a-z][a-z0-9-]{0,30}$/),
  /** It starts with the sessions of the browser this computer used to share. */
  inherits: z.boolean(),
});

/** What one seat takes: memory now, and processor time since it woke up. */
export const seatUsageSchema = z.object({
  seat: z.number().int().positive(),
  memoryBytes: z.number().int().nonnegative(),
  /** Grows while its processes live; smaller than before after they end. */
  cpuMs: z.number().int().nonnegative(),
  /** Its browser runs. */
  browser: z.boolean(),
});

export type ComputerSeat = z.infer<typeof computerSeatSchema>;
export type SeatUsage = z.infer<typeof seatUsageSchema>;
