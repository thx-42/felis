import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { totpNow } from "@felis/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { probeInstance } from "./device-login.ts";
import {
  handleOf,
  localSession,
  needsPassword,
  SecondFactorNeeded,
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

test("two-factor replaces the session, then asks for more than the password", async () => {
  const files = {
    setupToken: join(dir, "setup.token"),
    account: join(dir, "account.json"),
    data: join(dir, "data"),
  };
  const post = (path: string, token: string, body: object) =>
    fetch(`${origin}/api/auth${path}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        origin,
      },
      body: JSON.stringify(body),
    });
  const me = async (token: string) => {
    const headers = { authorization: `Bearer ${token}` };
    return (await fetch(`${origin}/api/me`, { headers })).status;
  };
  // Signed in by password: the instance limits how often a device code is claimed.
  const password = "a password of mine";
  const signedIn = await fetch(`${origin}/api/sign-in/password`, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ handle: "renamed", password }),
  });
  const token = signedIn.headers.get("set-auth-token") ?? "";
  const enabled = await post("/two-factor/enable", token, { password });
  const { totpURI } = z
    .object({ totpURI: z.string() })
    .parse(await enabled.json());
  const secret = new URL(totpURI).searchParams.get("secret") ?? "";
  const { code } = totpNow(secret);
  const verified = await post("/two-factor/verify-totp", token, { code });
  expect(verified.status).toBe(200);

  const renewed = verified.headers.get("set-auth-token") ?? "";
  expect(await me(token)).toBe(401);
  expect(await me(renewed)).toBe(200);
  await expect(localSession(origin, files, cipher)).rejects.toThrow(
    SecondFactorNeeded,
  );
}, 60_000);
