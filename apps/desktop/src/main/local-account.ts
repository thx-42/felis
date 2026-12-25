import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import { userInfo } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import { z } from "zod";
import { requestCode, waitForApproval } from "./device-login.ts";
import type { Cipher } from "./instances.ts";

const accountSchema = z.object({
  handle: z.string(),
  sealedPassword: z.string(),
  /** Whether the person chose the password, rather than this app. */
  chosen: z.boolean().default(false),
});
const contextSchema = z.object({ context: z.string() });

type Files = { setupToken: string; account: string; data: string };

/** A handle felis accepts, made from the Mac's account name: `Teo Babou` gives `teo_babou`. */
export function handleOf(name: string): string {
  const cleaned = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^[^a-z]+/, "")
    .slice(0, 32);
  return cleaned.length >= 2 ? cleaned : "moi";
}

/**
 * The handle the person has now: they may change it after the installation.
 * Read from the instance's own database, which this app keeps and updates.
 */
export function currentHandle(files: Pick<Files, "data">): string {
  const db = new DatabaseSync(join(files.data, "felis.db"), { readOnly: true });
  try {
    const row = db.prepare("select handle from user limit 1").get();
    return accountSchema.shape.handle.parse(row?.handle);
  } finally {
    db.close();
  }
}

/** The person's full name, as macOS knows it. */
async function fullName(): Promise<string> {
  if (process.platform === "linux") return userInfo().username;
  const { stdout } = await promisify(execFile)("id", ["-F"]).catch(() => ({
    stdout: "",
  }));
  return stdout.trim() || userInfo().username;
}

class RefusedError extends Error {
  readonly status: number;
  constructor(path: string, status: number) {
    super(`${path} answered ${status}`);
    this.status = status;
  }
}

async function post(
  origin: string,
  path: string,
  body: unknown,
  cookie?: string,
) {
  const response = await fetch(`${origin}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin,
      ...(cookie === undefined ? {} : { cookie }),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new RefusedError(path, response.status);
  }
  return response;
}

/**
 * Installs this Mac's instance for the person (D-201): their name from macOS,
 * a long random password kept sealed by the keychain. They never type it.
 */
async function install(origin: string, files: Files, cipher: Cipher) {
  const token = (await readFile(files.setupToken, "utf8")).trim();
  const displayName = (await fullName()).slice(0, 64);
  const handle = handleOf(userInfo().username);
  const started = await post(origin, "/api/setup", {
    token,
    handle,
    displayName,
  });
  const { context } = contextSchema.parse(await started.json());
  const password = randomBytes(32).toString("base64url");
  await post(origin, "/api/setup/password", { context, password });
  const account = {
    handle,
    sealedPassword: cipher.encrypt(password).toString("base64"),
  };
  await writeFile(files.account, JSON.stringify(account), { mode: 0o600 });
  await rm(files.setupToken, { force: true });
  return { handle, password };
}

async function stored(files: Files, cipher: Cipher) {
  const saved = accountSchema.parse(
    JSON.parse(await readFile(files.account, "utf8")),
  );
  return {
    ...saved,
    password: cipher.decrypt(Buffer.from(saved.sealedPassword, "base64")),
  };
}

/** Whether the person has yet to choose a password for this Mac's instance. */
export async function needsPassword(
  files: Files,
  cipher: Cipher,
): Promise<boolean> {
  return !(await stored(files, cipher)).chosen;
}

/** Keeps the password the person chose, sealed, to sign in with from now on. */
export async function rememberPassword(
  files: Files,
  cipher: Cipher,
  password: string,
): Promise<void> {
  const { handle } = await stored(files, cipher);
  const saved = {
    handle,
    sealedPassword: cipher.encrypt(password).toString("base64"),
    chosen: true,
  };
  await writeFile(files.account, JSON.stringify(saved), { mode: 0o600 });
}

/** The app cannot sign in alone: the person does it, in their browser. */
export class PersonNeededError extends Error {}

const signInSchema = z.looseObject({
  twoFactorRedirect: z.boolean().optional(),
});

async function signIn(origin: string, handle: string, password: string) {
  const response = await post(origin, "/api/sign-in/password", {
    handle,
    password,
  }).catch((error: unknown) => {
    // The password was changed from another device.
    if (error instanceof RefusedError && error.status === 401) {
      throw new PersonNeededError("the kept password is refused");
    }
    throw error;
  });
  if (signInSchema.parse(await response.json()).twoFactorRedirect) {
    throw new PersonNeededError("a second factor is asked for");
  }
  return response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
}

/** Replaces the password this app generated with the person's own. */
export async function setPassword(
  origin: string,
  files: Files,
  cipher: Cipher,
  next: string,
): Promise<void> {
  const { password } = await stored(files, cipher);
  const cookie = await signIn(origin, currentHandle(files), password);
  const body = { currentPassword: password, newPassword: next };
  await post(origin, "/api/auth/change-password", body, cookie);
  await rememberPassword(files, cipher, next);
}

async function account(origin: string, files: Files, cipher: Cipher) {
  const stored = await readFile(files.account, "utf8").then(
    (text) => accountSchema.parse(JSON.parse(text)),
    () => undefined,
  );
  if (stored === undefined) return install(origin, files, cipher);
  return {
    handle: currentHandle(files),
    password: cipher.decrypt(Buffer.from(stored.sealedPassword, "base64")),
  };
}

/**
 * The app's session on this Mac's instance: signed in with the sealed
 * password, then the usual device code, approved by the app itself.
 */
export async function localSession(
  origin: string,
  files: Files,
  cipher: Cipher,
): Promise<string> {
  const { handle, password } = await account(origin, files, cipher);
  const cookie = await signIn(origin, handle, password);
  const code = await requestCode(origin);
  const claim = await fetch(
    `${origin}/api/auth/device?user_code=${encodeURIComponent(code.user_code)}`,
    { headers: { cookie, origin }, signal: AbortSignal.timeout(15_000) },
  );
  if (!claim.ok) throw new Error(`device claim answered ${claim.status}`);
  await post(
    origin,
    "/api/auth/device/approve",
    { userCode: code.user_code },
    cookie,
  );
  return waitForApproval(
    origin,
    { ...code, interval: 1 },
    AbortSignal.timeout(60_000),
    true,
  );
}
