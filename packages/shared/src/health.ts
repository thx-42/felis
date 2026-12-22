import { z } from "zod";

export const healthStatuses = ["ok", "warn", "err", "off"] as const;
export const healthGroups = [
  "instance",
  "providers",
  "gateway",
  "sensors",
  "tools",
] as const;

export const healthFactSchema = z.object({
  key: z.string(),
  value: z.string(),
});
export const healthEventSchema = z.object({ at: z.number(), code: z.string() });

export const healthItemSchema = z.object({
  id: z.string(),
  group: z.enum(healthGroups),
  kind: z.string(),
  name: z.string(),
  status: z.enum(healthStatuses),
  code: z.string().nullable(),
  since: z.number().nullable(),
  facts: z.array(healthFactSchema),
  recent: z.array(healthEventSchema).max(5),
});

export const healthReportSchema = z.object({
  checkedAt: z.number(),
  items: z.array(healthItemSchema),
});

export type HealthItem = z.infer<typeof healthItemSchema>;
export type HealthReport = z.infer<typeof healthReportSchema>;
