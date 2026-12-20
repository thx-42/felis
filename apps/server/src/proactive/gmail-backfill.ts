import { z } from "zod";
import {
  accessToken,
  ensureOk,
  type GmailConnection,
  gmailApiUrl,
  readJson,
  readMails,
  send,
} from "./gmail.ts";
import type { Mail } from "./imap.ts";

const listSchema = z.object({
  messages: z.array(z.object({ id: z.string().min(1) })).optional(),
  nextPageToken: z.string().optional(),
});

/**
 * The next older inbox mails received since `since`, newest first, at most
 * `max`. `page` is Gmail's page token: null starts from the newest.
 */
export async function fetchOldGmail(
  connection: GmailConnection,
  page: string | null,
  since: Date,
  options?: { max?: number; fetch?: typeof fetch },
): Promise<{ page: string | null; mails: Mail[]; done: boolean }> {
  const fetcher = options?.fetch ?? fetch;
  const token = await accessToken(connection, fetcher);
  const search = new URLSearchParams({
    labelIds: "INBOX",
    q: `after:${Math.floor(since.getTime() / 1000)}`,
    maxResults: String(options?.max ?? 10),
  });
  if (page) search.set("pageToken", page);
  const response = await send(
    fetcher,
    `${gmailApiUrl}/messages?${search.toString()}`,
    token,
  );
  ensureOk(response);
  const list = await readJson(response, listSchema);
  const ids = (list.messages ?? []).map((one) => one.id);
  return {
    page: list.nextPageToken ?? null,
    mails: await readMails(fetcher, token, ids),
    done: !list.nextPageToken,
  };
}
