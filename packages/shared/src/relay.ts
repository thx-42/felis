import { z } from "zod";

/** `relay.example.com` becomes `wss://relay.example.com`; a trailing slash goes. */
function relayUrl(typed: string): string | undefined {
  const text = typed.trim();
  const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `wss://${text}`;
  if (!URL.canParse(full)) return undefined;
  const url = new URL(full);
  if (url.protocol !== "wss:" && url.protocol !== "ws:") return undefined;
  if (url.username || url.password || url.search || url.hash) return undefined;
  return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, "")}`;
}

/** Where a relay answers. `ws:` is fine: what passes is encrypted end to end. */
export const relayUrlSchema = z
  .string()
  .max(300)
  .transform((value, context) => {
    const url = relayUrl(value);
    if (url !== undefined) return url;
    context.addIssue({ code: "custom", message: "invalid relay url" });
    return z.NEVER;
  });

/** What a phone needs to reach this instance through a relay (D-417). */
export const relayAddressSchema = z.object({
  url: z.string(),
  /** The hash of the instance's public key: it names it and proves it. */
  id: z.string(),
  /** Shown to the phone only: the relay never learns it. */
  key: z.string(),
});

export const relaySettingsSchema = z.strictObject({
  enabled: z.boolean(),
  /** Another relay than felis's own; null: the default one. */
  url: relayUrlSchema.nullable(),
});

export const relayStateSchema = z.object({
  enabled: z.boolean(),
  url: z.string().nullable(),
  defaultUrl: z.string().nullable(),
  /** `direct`: the instance has its own https address, phones go there. */
  status: z.enum(["off", "direct", "connecting", "connected"]),
});

export type RelayAddress = z.infer<typeof relayAddressSchema>;
export type RelaySettings = z.infer<typeof relaySettingsSchema>;
export type RelayState = z.infer<typeof relayStateSchema>;
