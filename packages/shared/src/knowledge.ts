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
      evidence: z.string(),
      sources: z.array(z.string()),
      confidence: z.number().min(0).max(100),
    }),
  ),
});
export type Knowledge = z.infer<typeof knowledgeSchema>;
