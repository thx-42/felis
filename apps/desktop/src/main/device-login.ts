import { z } from "zod";

/** Must match the server's `desktopClientId` (apps/server/src/auth/auth.ts). */
export const desktopClientId = "felis-desktop";

const healthSchema = z.object({
  status: z.literal("ok"),
  name: z.literal("felis"),
});

const codeSchema = z.object({
  device_code: z.string().min(1),
  user_code: z.string().min(1),
  verification_uri_complete: z.url(),
  expires_in: z.number().positive(),
  interval: z.number().positive().default(5),
});
export type DeviceCode = z.infer<typeof codeSchema>;

const tokenSchema = z.object({ access_token: z.string().min(1) });
const tokenErrorSchema = z.object({
  error: z.enum([
    "authorization_pending",
    "slow_down",
    "expired_token",
    "access_denied",
    "invalid_grant",
    "invalid_request",
  ]),
});

/** Why a sign-in stopped; each maps to a message in the app's catalog. */
export type LoginFailure =
  | "unreachable"
  | "not-felis"
  | "denied"
  | "expired"
  | "cancelled";

export class LoginError extends Error {
  readonly reason: LoginFailure;
  constructor(reason: LoginFailure, cause?: unknown) {
    super(`Device sign-in stopped: ${reason}`, { cause });
    this.reason = reason;
  }
}

async function call(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(10_000),
    });
  } catch (error) {
    const { signal } = init;
    // A time limit that ran out is a silent server, not a person cancelling.
    if (signal?.aborted && signal.reason?.name !== "TimeoutError") {
      throw new LoginError("cancelled", error);
    }
    throw new LoginError("unreachable", error);
  }
}

/** Whether a felis instance answers at this origin. */
export async function probeInstance(origin: string): Promise<void> {
  const response = await call(`${origin}/api/health`, { method: "GET" });
  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok || !healthSchema.safeParse(body).success) {
    throw new LoginError("not-felis");
  }
}

const json = { "content-type": "application/json" };
export const loopback = /^(localhost|127(?:\.\d{1,3}){3}|\[::1\])$/i;

/**
 * The sign-in page to open: only the instance itself, over https or loopback
 * http. Anything else from a server response is refused (D-195).
 */
export function verificationUrl(
  raw: string,
  origin: string,
): string | undefined {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  if (url.username !== "" || url.password !== "") return undefined;
  if (url.origin !== origin) return undefined;
  if (url.protocol === "https:") return url.href;
  if (url.protocol === "http:" && loopback.test(url.hostname)) {
    return url.href;
  }
  return undefined;
}

/** Asks the instance for a code that the person approves in their browser. */
export async function requestCode(origin: string): Promise<DeviceCode> {
  const response = await call(`${origin}/api/auth/device/code`, {
    method: "POST",
    headers: json,
    body: JSON.stringify({ client_id: desktopClientId }),
  });
  const parsed = codeSchema.safeParse(
    await response.json().catch(() => undefined),
  );
  if (!response.ok || !parsed.success)
    throw new LoginError("not-felis", parsed.error);
  if (
    verificationUrl(parsed.data.verification_uri_complete, origin) === undefined
  )
    throw new LoginError("not-felis");
  return parsed.data;
}

/** `K7QDX4MR` as people read it: `K7QD-X4MR`. */
export function formatUserCode(code: string): string {
  const clean = code.replace(/[^A-Z0-9]/gi, "").toUpperCase();
  return clean.length === 8 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new LoginError("cancelled"));
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new LoginError("cancelled"));
      },
      { once: true },
    );
  });
}

const requestMs = 10_000;

/** One poll, never longer than what is left of the code's life. */
async function askToken(
  origin: string,
  code: DeviceCode,
  signal: AbortSignal,
  left: number,
): Promise<Response> {
  const limit = AbortSignal.timeout(Math.ceil(Math.min(requestMs, left)));
  try {
    return await call(`${origin}/api/auth/device/token`, {
      method: "POST",
      headers: json,
      signal: AbortSignal.any([signal, limit]),
      body: JSON.stringify({
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        device_code: code.device_code,
        client_id: desktopClientId,
      }),
    });
  } catch (error) {
    if (limit.aborted && !signal.aborted && left <= requestMs) {
      throw new LoginError("expired", error);
    }
    throw error;
  }
}

/**
 * Polls until the person approves (the session token), denies or lets the
 * code expire. Follows RFC 8628: waits `interval`, five seconds more on `slow_down`.
 */
export async function waitForApproval(
  origin: string,
  code: DeviceCode,
  signal: AbortSignal,
  immediate = false,
): Promise<string> {
  let interval = code.interval * 1000;
  let first = immediate;
  const deadline = Date.now() + code.expires_in * 1000;
  while (Date.now() < deadline) {
    if (first) first = false;
    else await wait(Math.min(interval, deadline - Date.now()), signal);
    const left = deadline - Date.now();
    if (left <= 0) break;
    const response = await askToken(origin, code, signal, left);
    const body: unknown = await response.json().catch(() => undefined);
    const token = tokenSchema.safeParse(body);
    if (response.ok && token.success) return token.data.access_token;
    if (response.status === 429) {
      interval += 5000;
      continue;
    }
    const failure = tokenErrorSchema.safeParse(body);
    if (!failure.success) throw new LoginError("not-felis", failure.error);
    if (failure.data.error === "slow_down") interval += 5000;
    else if (failure.data.error === "access_denied")
      throw new LoginError("denied");
    else if (failure.data.error !== "authorization_pending") {
      throw new LoginError("expired");
    }
  }
  throw new LoginError("expired");
}
