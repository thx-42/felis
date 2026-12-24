import { z } from "zod";
import { relayAddressSchema } from "./relay.ts";

/**
 * Linking a phone (D-387): the computer shows a QR code, the phone answers it
 * with the code of its own sign-in request, and the owner confirms on the
 * computer. The link only introduces the two: the sign-in stays RFC 8628's.
 */
export const phoneLinkOpenedSchema = z.object({
  code: z.string().min(1),
  expiresAt: z.iso.datetime(),
  /** How to reach this instance from anywhere; null when no relay does. */
  relay: relayAddressSchema.nullable(),
});

export const phoneLinkClaimSchema = z.strictObject({
  code: z.string().min(1).max(64),
  userCode: z.string().regex(/^[A-Z0-9]{8}$/),
  /** What the phone calls itself, such as "iPhone de Teo". */
  device: z.string().trim().min(1).max(60),
});

export const phoneLinkStateSchema = z.object({
  claim: phoneLinkClaimSchema.omit({ code: true }).nullable(),
});

export type PhoneLinkOpened = z.infer<typeof phoneLinkOpenedSchema>;
export type PhoneLinkClaim = z.infer<typeof phoneLinkClaimSchema>;
export type PhoneLinkState = z.infer<typeof phoneLinkStateSchema>;
