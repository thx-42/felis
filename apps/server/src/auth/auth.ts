import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer, deviceAuthorization, twoFactor } from "better-auth/plugins";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { clientIpHeader } from "../http/client-ip.ts";
import { secondFactorHook } from "./passkey-hooks.ts";
import { acceptPasskeyAsSecondFactor } from "./second-factor.ts";

/** The clients that may ask for a device code: the Mac app and the phone app. */
export const desktopClientId = "felis-desktop";
export const mobileClientId = "felis-mobile";
const deviceClients: readonly string[] = [desktopClientId, mobileClientId];
const passkeyLimit = { window: 60, max: 20 };
/** Passwords and codes can be guessed: few tries per minute and per address. */
const guessLimit = { window: 60, max: 10 };
export const passwordLength = { min: 10, max: 128 };

function secondFactorPasskey(origin: string) {
  return passkey({
    rpID: new URL(origin).hostname,
    rpName: "Felis",
    origin,
    // Adding a passkey needs a signed-in account; signing in with one only
    // finishes a password sign-in (D-205).
    authentication: {
      afterVerification: ({ ctx, clientData }) =>
        acceptPasskeyAsSecondFactor(ctx, clientData.id),
    },
  });
}

export function createAuth(options: {
  db: Database;
  origin: string;
  secret: string;
  password?: {
    hash: (password: string) => Promise<string>;
    verify: (data: { hash: string; password: string }) => Promise<boolean>;
  };
}) {
  const { db, origin, secret, password } = options;
  return betterAuth({
    appName: "Felis",
    baseURL: origin,
    trustedOrigins: [origin],
    secret,
    database: drizzleAdapter(db, { provider: "sqlite" }),
    // Profile changes go through our own API: a client must not set avatar_path.
    // Accounts are created by the installation, and signing in by password
    // goes through /api/sign-in/password, which knows handles, not e-mails.
    // There is no e-mail to reset a password or to send a code to.
    disabledPaths: [
      "/sign-up/email",
      "/update-user",
      "/request-password-reset",
      "/reset-password",
      "/two-factor/send-otp",
      "/two-factor/verify-otp",
    ],
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: passwordLength.min,
      maxPasswordLength: passwordLength.max,
      ...(password && { password }),
    },
    telemetry: { enabled: false },
    advanced: {
      database: { generateId: newId },
      ipAddress: { ipAddressHeaders: [clientIpHeader] },
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      // Read on every page load; it only checks a signed cookie.
      customRules: {
        "/get-session": false,
        "/passkey/*": passkeyLimit,
        "/sign-in/email": guessLimit,
        "/change-password": guessLimit,
        "/verify-password": guessLimit,
        "/two-factor/*": guessLimit,
        // First match wins: the app polls every few seconds while the owner
        // approves (RFC 8628), so polling is not limited like code guesses.
        "/device/token": { window: 60, max: 40 },
        "/device/*": guessLimit,
      },
    },
    user: {
      additionalFields: {
        handle: { type: "string", unique: true, input: false },
      },
    },
    hooks: { after: secondFactorHook(db) },
    plugins: [
      secondFactorPasskey(origin),
      // A passkey or an authenticator app is the second step of a sign-in.
      twoFactor({ issuer: "Felis" }),
      // The Mac and phone apps sign in through a browser (D-193, D-387).
      bearer(),
      deviceAuthorization({
        expiresIn: "10m",
        interval: "3s",
        validateClient: (clientId) => deviceClients.includes(clientId),
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
