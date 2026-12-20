import { randomBytes } from "node:crypto";
import type { GoogleCalendarStart, GoogleGmailStart } from "@felis/shared";
import { eq } from "drizzle-orm";
import { fetchOauthTokens } from "tsdav";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { sensor } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { createVault } from "../vault/vault.ts";
import { googleTokenUrl } from "./google-tokens.ts";
import { saveSensor } from "./sensor-store.ts";

type Vault = ReturnType<typeof createVault>;

/** Google's CalDAV endpoint and OAuth 2.0 addresses (D-103). */
export const googleCaldavUrl =
  "https://apidata.googleusercontent.com/caldav/v2/";
const authorizeUrl = "https://accounts.google.com/o/oauth2/v2/auth";
const scopes = {
  calendar: "https://www.googleapis.com/auth/calendar",
  // A sensor only reads the inbox (D-130); sending is the mail_send tool,
  // always after a human yes (D-303).
  gmail:
    "https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send",
} as const;
const pendingMs = 10 * 60_000;

/** Where Google sends the human back, to paste in the OAuth client. */
export const googleCallbackPath = "/api/google-calendar/callback";

type Pending = (
  | (GoogleCalendarStart & { service: "calendar" })
  | (GoogleGmailStart & { service: "gmail"; calendar?: undefined })
) & {
  workspaceId: string;
  userId: string;
  at: number;
};

type DistributiveOmit<T, K extends string> = T extends unknown
  ? Omit<T, K>
  : never;

const tokensSchema = z.object({ refresh_token: z.string().min(1) });

type Deps = {
  db: Database;
  vault: Vault;
  origin: string;
  /** Tests answer Google's token endpoint themselves. */
  fetch?: typeof fetch | undefined;
};

/** Trades the code for a refresh token; Google gives one with `consent`. */
async function exchange(
  deps: Deps,
  found: Pending,
  code: string,
  redirectUrl: string,
): Promise<string> {
  const tokens = tokensSchema.safeParse(
    await fetchOauthTokens(
      {
        authorizationCode: code,
        redirectUrl,
        clientId: found.clientId,
        clientSecret: found.clientSecret,
        tokenUrl: googleTokenUrl,
      },
      undefined,
      deps.fetch,
    ),
  );
  if (!tokens.success) {
    throw new AppError("GOOGLE_REFUSED", "api:errors.googleRefused");
  }
  return tokens.data.refresh_token;
}

/** A CalDAV sensor whose vault "password" is the refresh token. */
function storeCalendar(deps: Deps, found: Pending, refreshToken: string) {
  const saved = saveSensor(
    deps.db,
    deps.vault,
    { workspaceId: found.workspaceId },
    {
      name: found.name,
      config: {
        kind: "caldav",
        url: googleCaldavUrl,
        user: found.user,
        password: refreshToken,
        everyMinutes: 15,
        ...(found.calendar ? { calendar: found.calendar } : {}),
      },
    },
  );
  const { id, config } = saved.sensor;
  if (config.kind !== "caldav") throw new Error("A Google sensor is CalDAV.");
  const clientSecret = deps.vault.set(
    found.workspaceId,
    `sensor-${id}-client`,
    found.clientSecret,
  );
  const google = { clientId: found.clientId, clientSecret };
  deps.db
    .update(sensor)
    .set({ config: { ...config, google } })
    .where(eq(sensor.id, id))
    .run();
  return id;
}

/** A Gmail sensor whose vault "password" is the refresh token (D-130). */
function storeGmail(deps: Deps, found: Pending, refreshToken: string) {
  const id = newId();
  const { workspaceId } = found;
  const password = deps.vault.set(workspaceId, `sensor-${id}`, refreshToken);
  const clientSecret = deps.vault.set(
    workspaceId,
    `sensor-${id}-client`,
    found.clientSecret,
  );
  deps.db
    .insert(sensor)
    .values({
      id,
      workspaceId,
      name: found.name,
      config: {
        kind: "gmail",
        user: found.user,
        password,
        google: { clientId: found.clientId, clientSecret },
        everyMinutes: 5,
      },
      createdAt: new Date(),
    })
    .run();
  return id;
}

/** Sign-ins started and not finished, by their single-use state. */
export function createGoogleSignIns(deps: Deps) {
  const pending = new Map<string, Pending>();
  const redirectUrl = `${deps.origin}${googleCallbackPath}`;

  function start(input: DistributiveOmit<Pending, "at">): string {
    const state = randomBytes(24).toString("base64url");
    pending.set(state, { ...input, at: Date.now() });
    const search = new URLSearchParams({
      client_id: input.clientId,
      redirect_uri: redirectUrl,
      response_type: "code",
      scope: scopes[input.service],
      // A refresh token, every time: it is read without the human.
      access_type: "offline",
      prompt: "consent",
      login_hint: input.user,
      state,
    });
    return `${authorizeUrl}?${search}`;
  }

  /** The state is spent whatever happens next. */
  function take(state: string, userId: string): Pending {
    const found = pending.get(state);
    pending.delete(state);
    if (
      !found ||
      found.userId !== userId ||
      Date.now() - found.at > pendingMs
    ) {
      throw new AppError("OAUTH_EXPIRED", "api:errors.googleExpired");
    }
    return found;
  }

  async function finish(found: Pending, code: string): Promise<string> {
    const refreshToken = await exchange(deps, found, code, redirectUrl);
    return found.service === "gmail"
      ? storeGmail(deps, found, refreshToken)
      : storeCalendar(deps, found, refreshToken);
  }

  return { start, take, finish };
}

export type GoogleSignIns = ReturnType<typeof createGoogleSignIns>;
