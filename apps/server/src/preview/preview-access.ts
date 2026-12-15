import { randomBytes, timingSafeEqual } from "node:crypto";

/** What a preview shows: one person's project port on a machine. */
export type PreviewTarget = {
  userId: string;
  workspaceId: string;
  projectId: string;
  machineId: string;
  port: number;
};

type Entry = {
  target: PreviewTarget;
  cookieSecret: string;
  expiresAt: number;
  enterTokens: Map<string, number>;
};

export type PreviewAccess = ReturnType<typeof createPreviewAccess>;

const LABEL_TTL_MS = 12 * 60 * 60 * 1000;
const ENTER_TTL_MS = 60 * 1000;
const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";
const LABEL_BYTES = 16;
const SECRET_BYTES = 32;

/** 128 random bits as a lowercase base32 DNS label. */
function newLabel(): string {
  return base32Of(randomBytes(LABEL_BYTES));
}

function base32Of(bytes: Buffer): string {
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += BASE32.charAt((buffer >>> bits) & 0x1f);
      buffer &= (1 << bits) - 1;
    }
  }
  if (bits > 0) out += BASE32.charAt((buffer << (5 - bits)) & 0x1f);
  return out;
}

function newToken(): string {
  return randomBytes(SECRET_BYTES).toString("base64url");
}

function secretsMatch(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function purgeExpired(entries: Map<string, Entry>, at: number): void {
  for (const [label, entry] of entries) {
    if (entry.expiresAt <= at) {
      entries.delete(label);
      continue;
    }
    for (const [token, expiresAt] of entry.enterTokens) {
      if (expiresAt <= at) entry.enterTokens.delete(token);
    }
  }
}

function findOrCreate(
  entries: Map<string, Entry>,
  target: PreviewTarget,
  at: number,
  labelTtlMs: number,
): [string, Entry] {
  for (const [label, entry] of entries) {
    const same =
      entry.target.userId === target.userId &&
      entry.target.projectId === target.projectId &&
      entry.target.port === target.port;
    if (same) return [label, entry];
  }
  const label = newLabel();
  const entry: Entry = {
    target,
    cookieSecret: newToken(),
    expiresAt: at + labelTtlMs,
    enterTokens: new Map(),
  };
  entries.set(label, entry);
  return [label, entry];
}

/**
 * Labels and one-time entry tokens for the preview relay (D-170). Labels point
 * at a (person, project, port) for at most twelve hours; a label's cookie
 * secret only comes out through an entry token that lives a minute and works
 * once.
 */
export function createPreviewAccess(
  options: {
    now?: () => number;
    labelTtlMs?: number;
    enterTtlMs?: number;
    /** Checked on every use: a preview stops when its member or project is gone. */
    allowed?: (target: PreviewTarget) => boolean;
  } = {},
): {
  open(target: PreviewTarget): { label: string; enterToken: string };
  enter(label: string, enterToken: string): string | undefined;
  targetOf(label: string, cookieSecret: string): PreviewTarget | undefined;
} {
  const now = options.now ?? (() => Date.now());
  const labelTtlMs = options.labelTtlMs ?? LABEL_TTL_MS;
  const enterTtlMs = options.enterTtlMs ?? ENTER_TTL_MS;
  const entries = new Map<string, Entry>();
  const allowed = (target: PreviewTarget) =>
    options.allowed?.(target) !== false;

  return {
    open(target) {
      const at = now();
      purgeExpired(entries, at);
      const [label, entry] = findOrCreate(entries, target, at, labelTtlMs);
      // Opening again keeps a preview alive, and follows a project that moved.
      entry.expiresAt = at + labelTtlMs;
      entry.target = target;
      const enterToken = newToken();
      entry.enterTokens.set(enterToken, at + enterTtlMs);
      return { label, enterToken };
    },

    enter(label, enterToken) {
      const at = now();
      const entry = entries.get(label);
      if (entry === undefined || entry.expiresAt <= at) return undefined;
      const expiresAt = entry.enterTokens.get(enterToken);
      if (expiresAt === undefined) return undefined;
      if (expiresAt <= at || !allowed(entry.target)) return undefined;
      entry.enterTokens.delete(enterToken);
      return entry.cookieSecret;
    },

    targetOf(label, cookieSecret) {
      const at = now();
      const entry = entries.get(label);
      if (entry === undefined || entry.expiresAt <= at) return undefined;
      if (!secretsMatch(entry.cookieSecret, cookieSecret)) return undefined;
      return allowed(entry.target) ? entry.target : undefined;
    },
  };
}
