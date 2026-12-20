import { z } from "zod";
import { AppError } from "../errors.ts";
import { type GmailMessage, messageSchema, toMail } from "./gmail-message.ts";
import { googleTokenUrl } from "./google-tokens.ts";
import type { Mail } from "./imap.ts";

/** A Gmail connection: the human's own OAuth client and its refresh token. */
export type GmailConnection = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
};

/** Where the last check stopped: Gmail's history cursor. */
export type GmailState = { historyId: string };

type Fetcher = typeof fetch;

export const gmailApiUrl = "https://gmail.googleapis.com/gmail/v1/users/me";
const defaultMax = 20;
const timeoutMs = 30_000;

const tokenSchema = z.object({ access_token: z.string().min(1) });

const profileSchema = z.object({ historyId: z.string().min(1) });

const countSchema = z.object({ messagesTotal: z.number() });

const addedSchema = z.object({
  message: z.object({
    id: z.string().min(1),
    historyId: z.string().optional(),
  }),
});

const historySchema = z.object({
  historyId: z.string().optional(),
  nextPageToken: z.string().optional(),
  history: z
    .array(
      z.object({
        id: z.string().optional(),
        messagesAdded: z.array(addedSchema).optional(),
      }),
    )
    .optional(),
});

function unreachable(cause: unknown): AppError {
  return new AppError("GMAIL_UNREACHABLE", "common:errors.gmailUnreachable", {
    cause,
  });
}

function googleRefused(): AppError {
  return new AppError("GOOGLE_REFUSED", "api:errors.googleRefused");
}

export function ensureOk(response: Response): void {
  if (!response.ok) {
    throw unreachable(new Error(`Gmail answered HTTP ${response.status}.`));
  }
}

export async function readJson<T>(
  response: Response,
  schema: z.ZodType<T>,
): Promise<T> {
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    throw unreachable(error);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw unreachable(parsed.error);
  }
  return parsed.data;
}

export async function send(
  fetcher: Fetcher,
  url: string,
  token: string,
): Promise<Response> {
  try {
    return await fetcher(url, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw unreachable(error);
  }
}

/** Trades the refresh token for a short-lived access token. */
export async function accessToken(
  connection: GmailConnection,
  fetcher: Fetcher,
): Promise<string> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: connection.clientId,
    client_secret: connection.clientSecret,
    refresh_token: connection.refreshToken,
  });
  const response = await fetcher(googleTokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(timeoutMs),
  }).catch(() => null);
  if (!response?.ok) {
    throw googleRefused();
  }
  const parsed = tokenSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    throw googleRefused();
  }
  return parsed.data.access_token;
}

/** Records where the mailbox is, without returning any mail. */
async function readProfile(
  fetcher: Fetcher,
  token: string,
): Promise<{ state: GmailState; mails: Mail[] }> {
  const response = await send(fetcher, `${gmailApiUrl}/profile`, token);
  ensureOk(response);
  const profile = await readJson(response, profileSchema);
  return { state: { historyId: profile.historyId }, mails: [] };
}

function historyUrl(startHistoryId: string, pageToken?: string): string {
  const search = new URLSearchParams({
    startHistoryId,
    historyTypes: "messageAdded",
    labelId: "INBOX",
  });
  if (pageToken) {
    search.set("pageToken", pageToken);
  }
  return `${gmailApiUrl}/history?${search.toString()}`;
}

type HistoryBatch = {
  ids: string[];
  truncated: boolean;
  historyId: string | null;
  /** The last history entry whose arrivals are all in `ids`. */
  cursor: string | null;
};

/**
 * The added message ids, deduplicated, about `max` kept; null on a stale
 * cursor. A history entry is kept whole or not at all, and `cursor` is the
 * last one kept: the next read starts after the arrivals it holds.
 */
async function collectIds(
  fetcher: Fetcher,
  token: string,
  startHistoryId: string,
  max: number,
): Promise<HistoryBatch | null> {
  const seen = new Set<string>();
  const ids: string[] = [];
  let historyId: string | null = null;
  let cursor: string | null = null;
  let page: string | undefined = historyUrl(startHistoryId);
  while (page !== undefined) {
    const response = await send(fetcher, page, token);
    if (response.status === 404) return null;
    ensureOk(response);
    const history = await readJson(response, historySchema);
    historyId ??= history.historyId ?? null;
    for (const entry of history.history ?? []) {
      const added = (entry.messagesAdded ?? [])
        .map((one) => one.message.id)
        .filter((id) => !seen.has(id));
      // A full batch waits for the next read; one entry alone always passes.
      if (ids.length > 0 && ids.length + added.length > max) {
        return { ids, truncated: true, historyId, cursor };
      }
      for (const id of added) seen.add(id);
      ids.push(...added);
      cursor = entry.id ?? cursor;
    }
    page = history.nextPageToken
      ? historyUrl(startHistoryId, history.nextPageToken)
      : undefined;
  }
  return { ids, truncated: false, historyId, cursor };
}

async function readMessage(
  fetcher: Fetcher,
  token: string,
  id: string,
): Promise<GmailMessage | null> {
  const url = `${gmailApiUrl}/messages/${encodeURIComponent(id)}?format=full`;
  const response = await send(fetcher, url, token);
  if (response.status === 404) {
    // Deleted between the history and the fetch: nothing to read.
    return null;
  }
  ensureOk(response);
  return await readJson(response, messageSchema);
}

export async function readMails(
  fetcher: Fetcher,
  token: string,
  ids: string[],
): Promise<Mail[]> {
  const mails: Mail[] = [];
  for (const id of ids) {
    const message = await readMessage(fetcher, token, id);
    if (message)
      mails.push(
        toMail(message, async (attachment) => {
          const response = await send(
            fetcher,
            `${gmailApiUrl}/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachment)}`,
            token,
          );
          if (response.status === 404) return;
          ensureOk(response);
          const { data } = await readJson(
            response,
            z.object({ data: z.string().max(35_000_000) }),
          );
          return Buffer.from(data, "base64url");
        }),
      );
  }
  return mails;
}

/**
 * New inbox mails since `state`. Without a state, it only records where the
 * mailbox is now and returns no mail: old mails never trigger.
 */
export async function fetchNewGmail(
  connection: GmailConnection,
  state: GmailState | null,
  options?: { max?: number; fetch?: typeof fetch },
): Promise<{ state: GmailState; mails: Mail[] }> {
  const fetcher = options?.fetch ?? fetch;
  const max = options?.max ?? defaultMax;
  const token = await accessToken(connection, fetcher);
  if (!state) {
    return await readProfile(fetcher, token);
  }
  const batch = await collectIds(fetcher, token, state.historyId, max);
  if (!batch) {
    // The cursor is too old for Gmail: remember where the mailbox is now.
    return await readProfile(fetcher, token);
  }
  const mails = await readMails(fetcher, token, batch.ids);
  // Cut short, it resumes after the last entry read whole: a message changed
  // since its arrival has a later history id, which would skip arrivals.
  const nextHistoryId = batch.truncated
    ? (batch.cursor ?? state.historyId)
    : (batch.historyId ?? state.historyId);
  return { state: { historyId: nextHistoryId }, mails };
}

/** Reads the profile and counts its messages: the "Test" button. */
export async function testGmail(
  connection: GmailConnection,
  options?: { fetch?: typeof fetch },
): Promise<{ messages: number }> {
  const fetcher = options?.fetch ?? fetch;
  const token = await accessToken(connection, fetcher);
  const response = await send(fetcher, `${gmailApiUrl}/profile`, token);
  ensureOk(response);
  const profile = await readJson(response, countSchema);
  return { messages: profile.messagesTotal };
}
