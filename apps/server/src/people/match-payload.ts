import { documentPartySchema } from "@felis/shared";
import { z } from "zod";

/** Key of the rejection memory for « this name is not this card ». */
export const matchRejection = "match";

const matchTargetShape = {
  libraryKey: z.string().min(1),
  path: z.string().min(1),
  /** Which file it was: a later file at the same path is another one. */
  file: z.object({
    name: z.string(),
    addedBy: z.string().nullable(),
  }),
  party: documentPartySchema,
};
const matchTargetSchema = z.object(matchTargetShape);
export type MatchTarget = z.infer<typeof matchTargetSchema>;

export const matchPayloadSchema = z.object({
  ...matchTargetShape,
  confidence: z.number().int().min(0).max(100).optional(),
  /** Other documents naming the same person: one question settles them all. */
  others: z.array(matchTargetSchema).optional(),
});
export type MatchPayload = z.infer<typeof matchPayloadSchema>;
