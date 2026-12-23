import { z } from "zod";

/** The parts of the providers' page, each a tab of its own under it (D-287). */
export const providerTabs = [
  "usage",
  "limits",
  "accounts",
  "models",
  "machines",
  "search",
] as const;

export const providerTabSchema = z.enum(providerTabs);

export type ProviderTab = z.infer<typeof providerTabSchema>;
