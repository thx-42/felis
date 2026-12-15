import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/** How long a viewer may load the files of the version it was handed. */
const lifetimeMs = 12 * 60 * 60 * 1000;

const nonce = z.string().min(16).max(128);

const payloadSchema = z.union([
  z.tuple([
    z.uuid(),
    z.coerce.number().int().positive(),
    z.coerce.number().int().positive(),
    z.literal("public"),
    nonce,
  ]),
  z.tuple([
    z.uuid(),
    z.coerce.number().int().positive(),
    z.coerce.number().int().positive(),
    z.string().min(1).max(200),
    nonce,
  ]),
]);

export type FileGrant =
  | {
      artifactId: string;
      version: number;
      /** Handed out by the public page: good only while the artifact is public. */
      public: true;
    }
  | {
      artifactId: string;
      version: number;
      /** Handed out to this member: checked while they still reach it. */
      userId: string;
    };

function signature(key: Buffer, payload: string): string {
  return createHmac("sha256", key).update(payload).digest("base64url");
}

/**
 * The part of a file address that grants a version for a while (D-120): in
 * the path, so a page's relative links keep it, and no cookie is needed.
 * Every grant carries a fresh random part, also used to bind a page's bridge.
 */
export function signFiles(
  key: Buffer,
  grant: FileGrant,
  now = Date.now(),
): string {
  const expires = Math.ceil((now + lifetimeMs) / 1000);
  const fresh = randomBytes(16).toString("base64url");
  const audience = "public" in grant ? "public" : grant.userId;
  const payload = Buffer.from(
    `${grant.artifactId}.${grant.version}.${expires}.${audience}.${fresh}`,
  ).toString("base64url");
  return `${payload}.${signature(key, payload)}`;
}

/** The version a token grants, or undefined when forged or expired. */
export function verifyFiles(
  key: Buffer,
  token: string,
  now = Date.now(),
): FileGrant | undefined {
  const [payload, given, extra] = token.split(".");
  if (!payload || !given || extra !== undefined) return undefined;
  const expected = Buffer.from(signature(key, payload));
  const received = Buffer.from(given);
  if (
    expected.length !== received.length ||
    !timingSafeEqual(expected, received)
  ) {
    return undefined;
  }
  const parsed = payloadSchema.safeParse(
    Buffer.from(payload, "base64url").toString().split("."),
  );
  if (!parsed.success) return undefined;
  const [artifactId, version, expires, audience, random] = parsed.data;
  if (expires * 1000 <= now) return undefined;
  if (random === undefined) return undefined;
  return audience === "public"
    ? { artifactId, version, public: true }
    : { artifactId, version, userId: audience };
}
