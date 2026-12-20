import { z } from "zod";

export const entitySchema = z.object({
  kind: z.enum([
    "address",
    "phone",
    "email",
    "identifier",
    "name",
    "company",
    "reference",
    "money",
    "date",
  ]),
  value: z.string(),
  label: z.string(),
  source: z.string(),
  role: z.string().nullable().optional(),
  family: z.string().optional(),
});
export type Entity = z.infer<typeof entitySchema>;
export const knowledgeSchema = z.object({
  nodes: z.array(
    z.object({
      id: z.string(),
      self: z.literal(true).optional(),
      kind: z.enum(["file", "person", "company", "value"]),
      label: z.string(),
    }),
  ),
  edges: z.array(
    z.object({
      from: z.string(),
      to: z.string(),
      kind: z.union([
        entitySchema.shape.kind,
        z.enum(["household", "party", "relation"]),
      ]),
      label: z.string().nullable(),
      confirmed: z.boolean(),
      evidence: z.string(),
      sources: z.array(z.string()),
      confidence: z.number().min(0).max(100),
    }),
  ),
});
export type Knowledge = z.infer<typeof knowledgeSchema>;

const discoveryCard = z.object({ cardId: z.string(), name: z.string() });
const discoveryDocument = z.object({
  path: z.string(),
  documentTitle: z.string(),
});
export const discoveriesSchema = z.array(
  z.discriminatedUnion("kind", [
    discoveryDocument.extend({
      ...discoveryCard.shape,
      kind: z.literal("question"),
      questionId: z.string(),
      relation: z.string(),
      party: z.string(),
      evidence: z.string(),
      confidence: z.number().min(0).max(100),
    }),
    discoveryDocument.extend({
      kind: z.literal("deadline"),
      due: z.iso.date(),
      title: z.string(),
      question: z.string().nullable(),
      cardId: z.string().nullable(),
    }),
    discoveryCard.extend({
      kind: z.literal("conflict"),
      field: z.enum(["phone", "email", "address"]),
      values: z
        .array(
          z.object({
            value: z.string(),
            label: z.string(),
            source: z.string(),
          }),
        )
        .min(2),
    }),
  ]),
);
export type Discovery = z.infer<typeof discoveriesSchema>[number];
