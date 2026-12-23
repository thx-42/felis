import { z } from "zod";

/** The parts of the providers' page, each a tab of its own under it (D-287). */
export const providerTabs = [
  "usage",
  "limits",
  "interfaces",
  "accounts",
  "models",
  "machines",
  "search",
] as const;

export const providerTabSchema = z.enum(providerTabs);

export type ProviderTab = z.infer<typeof providerTabSchema>;

/** Those with their own line in the settings, rather than a tab. */
const pages = ["usage", "limits", "interfaces"] as const;
export type ProviderPageTab = (typeof pages)[number];

export function isPage(tab: ProviderTab): tab is ProviderPageTab {
  return pages.some((one) => one === tab);
}
