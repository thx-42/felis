import { z } from "zod";
import { agentAppearanceSchema } from "./appearance.ts";

/** What a first agent takes off its human's shoulders to begin with. */
export const firstHelpSchema = z.enum(["mail", "papers", "trip", "talk"]);

/** One's first agent, chosen by its face: named and dressed from the start. */
export const adoptSchema = z.strictObject({
  name: z.string().trim().min(1).max(14),
  appearance: agentAppearanceSchema,
  provider: z.string().min(1),
  model: z.string().min(1),
  help: firstHelpSchema,
});

export type FirstHelp = z.infer<typeof firstHelpSchema>;
export type Adopt = z.infer<typeof adoptSchema>;
