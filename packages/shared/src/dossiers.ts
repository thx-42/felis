import { z } from "zod";

const isoCurrencySchema = z.string().regex(/^[A-Z]{3}$/);
const safeAmountSchema = z
  .number()
  .int()
  .positive()
  .max(Number.MAX_SAFE_INTEGER);

/** One dated fact in a dossier, with the exact source excerpt that supports it. */
export const dossierEventSchema = z.object({
  kind: z.enum([
    "quote",
    "contract",
    "amendment",
    "invoice",
    "credit",
    "payment",
    "received",
    "complete",
    "requested",
    "approved",
    "rework",
    "delivery",
  ]),
  date: z.iso.date(),
  issuer: z.string().trim().min(1).max(200),
  reference: z.string().trim().min(1).max(120),
  amountMinor: safeAmountSchema.nullable(),
  currency: isoCurrencySchema.nullable(),
  evidence: z.string().min(1).max(300),
  confidence: z.number().int().min(0).max(100),
});
export type DossierEvent = z.infer<typeof dossierEventSchema>;

/** A stored event, linked to its proof and to whether a human confirmed it. */
export type DossierEntry = DossierEvent & {
  id: string;
  path: string;
  confirmed: boolean;
};

export const dossierEntrySchema = dossierEventSchema.extend({
  id: z.string().min(1),
  path: z.string().min(1),
  confirmed: z.boolean(),
});

export const dossierReportSchema = z.object({
  dossiers: z.array(
    z.object({
      id: z.string().min(1),
      issuer: z.string().min(1),
      reference: z.string().min(1),
      events: z.array(dossierEntrySchema),
      balances: z.array(
        z.object({
          currency: isoCurrencySchema,
          invoiced: z.number().int().nonnegative(),
          credited: z.number().int().nonnegative(),
          paid: z.number().int().nonnegative(),
          balance: z.number().int(),
        }),
      ),
    }),
  ),
  metrics: z.array(
    z.object({
      from: z.iso.date(),
      to: z.iso.date(),
      count: z.number().int().nonnegative(),
      open: z.number().int().nonnegative(),
      missing: z.number().int().nonnegative(),
      medianDays: z.number().nonnegative().nullable(),
      p90Days: z.number().nonnegative().nullable(),
    }),
  ),
  anomalies: z.array(
    z.object({
      dossierId: z.string().min(1),
      kind: z.string().min(1),
      eventIds: z.array(z.string().min(1)),
    }),
  ),
});
export type DossierReport = z.infer<typeof dossierReportSchema>;
