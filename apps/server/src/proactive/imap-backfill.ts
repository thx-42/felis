import {
  createClient,
  type ImapConnection,
  type Mail,
  openMailbox,
  readOne,
  type SearchClient,
  unreachable,
} from "./imap.ts";

/** Where the taking back stopped: mails below `before` are still to read. */
export type BackfillCursor = { uidValidity: string; before: number };

/**
 * The next older mails received since `since`, newest first, at most `max`.
 * A changed UIDVALIDITY starts over from the newest: what was already kept is
 * recognised by its Message-ID and not kept twice.
 */
export async function fetchOldMail(
  connection: ImapConnection,
  cursor: BackfillCursor | null,
  since: Date,
  options?: {
    max?: number;
    createClient?: (connection: ImapConnection) => SearchClient;
  },
): Promise<{ cursor: BackfillCursor; mails: Mail[]; done: boolean }> {
  const max = options?.max ?? 10;
  const client = (options?.createClient ?? createClient)(connection);
  try {
    try {
      await client.connect();
    } catch (error) {
      throw unreachable(connection.host, error);
    }
    const mailbox = await openMailbox(client, connection);
    const uidValidity = String(mailbox.uidValidity);
    const before =
      cursor?.uidValidity === uidValidity ? cursor.before : mailbox.uidNext;
    const found = (await client.search({ since }, { uid: true })) || [];
    const left = found.filter((uid) => uid < before).sort((a, b) => b - a);
    const batch = left.slice(0, max);
    const mails: Mail[] = [];
    for (const uid of batch) {
      const mail = await readOne(client, { uid });
      if (mail) mails.push(mail);
    }
    return {
      cursor: { uidValidity, before: batch.at(-1) ?? before },
      mails,
      done: left.length <= max,
    };
  } finally {
    if (client.usable) await client.logout();
  }
}
