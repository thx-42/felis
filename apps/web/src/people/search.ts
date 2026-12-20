import { z } from "@felis/shared";

/** The People page: the open card, and the circle the list is filtered to. */
export const peopleSearchSchema = z.object({
  card: z.string().optional().catch(undefined),
  circle: z.string().optional().catch(undefined),
});
