import { type ChildProcess, spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { probeInstance } from "./device-login.ts";
import {
  handleOf,
  localSession,
  needsPassword,
  PersonNeededError,
  setPassword,
} from "./local-account.ts";

const port = 4790 + Math.floor(Math.random() * 100);
const origin = `http://localhost:${port}`;
let dir: string;
let server: ChildProcess;
// The keychain stands for itself here: what matters is that the password is sealed.
const cipher = {
  encrypt: (plain: string) => Buffer.from(plain).reverse(),
  decrypt: (sealed: Buffer) => Buffer.from(sealed).reverse().toString(),
};

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-local-"));
  server = spawn(
    process.execPath,
    [join(import.meta.dirname, "../../../server/src/main.ts")],
    {
      env: {
        ...process.env,
        FELIS_LISTEN: `127.0.0.1:${port}`,
        FELIS_ORIGIN: origin,
        FELIS_DATA_DIR: join(dir, "data"),
        FELIS_SETUP_TOKEN_FILE: join(dir, "setup.token"),
      },
      stdio: "ignore",
    },
  );
  for (let tries = 0; ; tries++) {
    try {
      await probeInstance(origin);
      break;
    } catch (error) {
      if (tries > 600) throw error;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
}, 60_000);

afterAll(async () => {
  server.kill();
  await rm(dir, { recursive: true, force: true });
});

test("handles come from the Mac's account name", () => {
  expect(handleOf("Théo Babou")).toBe("theo_babou");
  expect(handleOf("42")).toBe("moi");
});

test("the app installs this Mac's instance, then signs in again by itself", async () => {
  const files = {
    setupToken: join(dir, "setup.token"),
    account: join(dir, "account.json"),
    data: join(dir, "data"),
  };
  const first = await localSession(origin, files, cipher);
  const me = await fetch(`${origin}/api/me`, {
    headers: { authorization: `Bearer ${first}` },
  });
  expect(me.status).toBe(200);
  // The setup token is spent and gone; the password is kept sealed only.
  expect(existsSync(files.setupToken)).toBe(false);
  const stored = await readFile(files.account, "utf8");
  expect(stored).not.toContain(
    cipher.decrypt(Buffer.from(JSON.parse(stored).sealedPassword, "base64")),
  );

  const again = await localSession(origin, files, cipher);
  expect(again).not.toBe(first);
}, 60_000);

test("signs in again after the person changed their handle", async () => {
  const files = {
    setupToken: join(dir, "setup.token"),
    account: join(dir, "account.json"),
    data: join(dir, "data"),
  };
  const token = await localSession(origin, files, cipher);
  const renamed = await fetch(`${origin}/api/me`, {
    method: "PATCH",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      origin,
    },
    body: JSON.stringify({ handle: "renamed" }),
  });
  expect(renamed.status).toBe(200);
  await expect(localSession(origin, files, cipher)).resolves.toBeTruthy();
});

test("signs in with the password the person chose", async () => {
  const files = {
    setupToken: join(dir, "setup.token"),
    account: join(dir, "account.json"),
    data: join(dir, "data"),
  };
  await localSession(origin, files, cipher);
  expect(await needsPassword(files, cipher)).toBe(true);

  await setPassword(origin, files, cipher, "a password of mine");

  expect(await needsPassword(files, cipher)).toBe(false);
  expect(await readFile(files.account, "utf8")).not.toContain("of mine");
  // The new password is the one the instance now accepts. No second session
  // here: the instance limits how often a device code is claimed.
  const typed = await fetch(`${origin}/api/sign-in/password`, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ handle: "renamed", password: "a password of mine" }),
  });
  expect(typed.status).toBe(200);
});

/** What an authenticator app shows for this secret now (RFC 6238). */
function codeOf(secret: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.replace(/=+$/, "")]
    .map((char) => alphabet.indexOf(char).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from(
    (bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)),
  );
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac("sha1", key).update(counter).digest();
  const at = (hash.at(-1) ?? 0) & 15;
  return String((hash.readUInt32BE(at) & 0x7fffffff) % 1e6).padStart(6, "0");
}

test("with a second factor on, the person signs in, not the app", async () => {
  const files = {
    setupToken: join(dir, "setup.token"),
    account: join(dir, "account.json"),
    data: join(dir, "data"),
  };
  const password = "a password of mine";
  const send = (path: string, body: unknown, cookie = "") =>
    fetch(`${origin}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin, cookie },
      body: JSON.stringify(body),
    });
  const typed = await send("/api/sign-in/password", {
    handle: "renamed",
    password,
  });
  const cookie = typed.headers.getSetCookie()[0]?.split(";")[0] ?? "";
  const enabled = await send(
    "/api/auth/two-factor/enable",
    { password },
    cookie,
  );
  const { totpURI } = (await enabled.json()) as { totpURI: string };
  const code = codeOf(new URL(totpURI).searchParams.get("secret") ?? "");
  const verified = await send(
    "/api/auth/two-factor/verify-totp",
    { code },
    cookie,
  );
  expect(verified.status).toBe(200);

  // The session is another one now: its token is what the app must follow.
  const me = (headers: Record<string, string>) =>
    fetch(`${origin}/api/me`, { headers }).then(({ status }) => status);
  const [token = ""] = (verified.headers.get("set-auth-token") ?? "").split(
    ".",
  );
  expect(await me({ cookie })).toBe(401);
  expect(await me({ authorization: `Bearer ${token}` })).toBe(200);

  await expect(localSession(origin, files, cipher)).rejects.toThrow(
    PersonNeededError,
  );
});
