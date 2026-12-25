import { z } from "zod";

/** Instructions an agent had, and when others took their place. */
export const instructionVersionSchema = z.object({
  replacedAt: z.iso.datetime(),
  body: z.string(),
});
export type InstructionVersion = z.infer<typeof instructionVersionSchema>;

export const instructionVersionsSchema = z.object({
  versions: z.array(instructionVersionSchema),
});
