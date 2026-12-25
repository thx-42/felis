import { z } from "zod";

/** People's cards: members, and those the agents met who never talk to them (D-299). */

export const personCardKinds = ["member", "person", "company"] as const;
export const personCardKindSchema = z.enum(personCardKinds);
export const personCardStatusSchema = z.enum(["provisional", "confirmed"]);

const nameSchema = z.string().trim().min(1).max(200);

export const circleSchema = z.object({
  id: z.string(),
  name: z.string(),
  position: z.number().int(),
});

/** A fact always says where it comes from, and how sure it is (0 to 100). */
export const personCardFactSchema = z.object({
  id: z.string(),
  key: z.string(),
  value: z.string(),
  source: z.string(),
  sourceDocPath: z.string().nullable(),
  confidence: z.number().int().min(0).max(100),
  addedByMemberId: z.string().nullable(),
  addedAt: z.iso.datetime(),
  confirmed: z.boolean(),
});

export const personCardNoteSchema = z.object({
  id: z.string(),
  body: z.string(),
  authorMemberId: z.string().nullable(),
  at: z.iso.datetime(),
});

/** `member:<id>`, `role:<id>` or `external`: who the agent talks to. */
export const personCardAudienceSchema = z
  .string()
  .regex(/^(member:[\w-]+|role:[\w-]+|external)$/);

export const personCardNameSchema = z.object({
  audience: personCardAudienceSchema,
  value: z.string(),
});

export const personCardAliasSchema = z.object({
  name: z.string(),
  confirmed: z.boolean(),
});

export const personCardSummarySchema = z.object({
  id: z.string(),
  kind: personCardKindSchema,
  name: z.string(),
  circleId: z.string(),
  status: personCardStatusSchema,
  memberId: z.string().nullable(),
  originDocPath: z.string().nullable(),
  createdByMemberId: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

/** A workspace library document linked to a card. */
export const personCardDocumentSchema = z.object({
  path: z.string(),
  name: z.string(),
  type: z.string().nullable(),
  date: z.string(),
});
export type PersonCardDocument = z.infer<typeof personCardDocumentSchema>;

/** An open question about this card, with how sure the agent was when stored. */
export const personCardQuestionSchema = z.object({
  id: z.string(),
  kind: z.enum(["fact", "match"]),
  question: z.string(),
  confidence: z.number().int().min(0).max(100).nullable(),
});
export type PersonCardQuestion = z.infer<typeof personCardQuestionSchema>;

/** A value said twice differently, from two different sources. */
export const personCardConflictSchema = z.object({
  key: z.string(),
  field: z.enum(["phone", "email", "address", "other"]),
  values: z
    .array(
      z.object({
        value: z.string(),
        source: z.string(),
      }),
    )
    .min(2),
});
export type PersonCardConflict = z.infer<typeof personCardConflictSchema>;

export const personCardDetailSchema = personCardSummarySchema.extend({
  facts: z.array(personCardFactSchema),
  notes: z.array(personCardNoteSchema),
  names: z.array(personCardNameSchema),
  aliases: z.array(personCardAliasSchema),
  documents: z.array(personCardDocumentSchema),
  questions: z.array(personCardQuestionSchema).optional(),
  conflicts: z.array(personCardConflictSchema).optional(),
});

export const personCardListSchema = z.object({
  circles: z.array(circleSchema),
  cards: z.array(personCardSummarySchema),
});

export const createPersonCardSchema = z.strictObject({
  kind: z.enum(["person", "company"]),
  name: nameSchema,
  circleId: z.string().optional(),
});

export const addPersonCardFactSchema = z.strictObject({
  key: z.string().trim().min(1).max(100),
  value: z.string().trim().min(1).max(2_000),
  source: z.string().trim().min(1).max(300),
  sourceDocPath: z.string().max(500).optional(),
  confidence: z.number().int().min(0).max(100),
});

export const addPersonCardNoteSchema = z.strictObject({
  body: z.string().trim().min(1).max(20_000),
});

export const setPersonCardNameSchema = z.strictObject({
  audience: personCardAudienceSchema,
  value: nameSchema,
});

export const updatePersonCardSchema = z.strictObject({
  name: nameSchema.optional(),
  circleId: z.string().optional(),
  status: z.literal("confirmed").optional(),
});

export const mergePersonCardsSchema = z.strictObject({
  into: z.string().min(1),
});

export const circleInputSchema = z.strictObject({ name: nameSchema });

/** A question about people: the first answer settles it for everyone. */
export const personQuestionSchema = z.object({
  id: z.string(),
  cardId: z.string().nullable(),
  kind: z.enum(["fact", "match"]),
  question: z.string(),
  answer: z.enum(["yes", "no"]).nullable(),
  answeredByMemberId: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export const answerPersonQuestionSchema = z.strictObject({
  answer: z.enum(["yes", "no"]),
});

export type Circle = z.infer<typeof circleSchema>;
export type PersonCardFact = z.infer<typeof personCardFactSchema>;
export type PersonCardSummary = z.infer<typeof personCardSummarySchema>;
export type PersonCardDetail = z.infer<typeof personCardDetailSchema>;
export type PersonCardList = z.infer<typeof personCardListSchema>;
export type AddPersonCardFact = z.infer<typeof addPersonCardFactSchema>;
export type PersonQuestion = z.infer<typeof personQuestionSchema>;
