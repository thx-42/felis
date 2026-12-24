import { createHash, randomBytes } from "node:crypto";
import type {
  PhoneLinkClaim,
  PhoneLinkOpened,
  PhoneLinkState,
} from "@felis/shared";
import { AppError } from "../errors.ts";

const lifetimeMs = 5 * 60_000;
const maxLive = 50;

type Link = {
  userId: string;
  expiresAt: number;
  claim: PhoneLinkState["claim"];
};

function hashOf(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

/**
 * The QR codes waiting for a phone, in memory: a restart only means showing a
 * new one. A code is 128 random bits, serves once, and grants nothing by
 * itself: the owner still approves the sign-in from their computer.
 */
export function createPhoneLinks(now = () => Date.now()) {
  const live = new Map<string, Link>();

  function find(code: string): Link {
    const link = live.get(hashOf(code));
    if (link === undefined || link.expiresAt <= now()) {
      throw new AppError("NOT_FOUND", "api:errors.phoneLinkExpired");
    }
    return link;
  }

  return {
    open(userId: string): Omit<PhoneLinkOpened, "relay"> {
      for (const [key, link] of live) {
        // One code per person: showing a new one ends the previous.
        if (link.expiresAt <= now() || link.userId === userId) live.delete(key);
      }
      const oldest = live.keys().next().value;
      if (live.size >= maxLive && oldest !== undefined) live.delete(oldest);
      const code = randomBytes(16).toString("base64url");
      const expiresAt = now() + lifetimeMs;
      live.set(hashOf(code), { userId, expiresAt, claim: null });
      return { code, expiresAt: new Date(expiresAt).toISOString() };
    },
    claim({ code, userCode, device }: PhoneLinkClaim): void {
      const link = find(code);
      if (link.claim !== null) {
        throw new AppError("NOT_FOUND", "api:errors.phoneLinkExpired");
      }
      link.claim = { userCode, device };
    },
    /** What the owner's computer shows; nobody else learns the code exists. */
    read(userId: string, code: string): PhoneLinkState {
      const link = find(code);
      if (link.userId !== userId) {
        throw new AppError("NOT_FOUND", "api:errors.phoneLinkExpired");
      }
      return { claim: link.claim };
    },
  };
}

export type PhoneLinks = ReturnType<typeof createPhoneLinks>;
