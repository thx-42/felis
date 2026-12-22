import { expect, test } from "vitest";
import { fetchOldGmail } from "./gmail-backfill.ts";
import { googleTokenUrl } from "./google-tokens.ts";
import type { ImapConnection, SearchClient } from "./imap.ts";
import { fetchOldMail } from "./imap-backfill.ts";

const connection: ImapConnection = {
  host: "imap.example.test",
  port: 993,
  secure: true,
  user: "demo@example.test",
  password: "synthetic",
  mailbox: "INBOX",
};

function raw(uid: number) {
  return Buffer.from(
    `From: Atelier Fictif <compta@example.test>\r\nSubject: Facture ${uid}\r\nMessage-ID: <m${uid}@example.test>\r\n\r\nBonjour\r\n`,
  );
}

test("older IMAP mails come newest first, in batches, until the chosen day", async () => {
  const searched: Date[] = [];
  let uidValidity = 7n;
  const client: SearchClient = {
    usable: true,
    connect: async () => undefined,
    logout: async () => undefined,
    mailboxOpen: async () => ({ uidValidity, uidNext: 10, exists: 4 }),
    search: async ({ since }) => {
      searched.push(since);
      return [3, 5, 8, 9];
    },
    fetch: async function* (range) {
      const uid = Number(range.split(":")[0]);
      yield { uid, source: raw(uid) };
    },
  };
  const since = new Date("2025-01-01T00:00:00Z");
  const options = { max: 2, createClient: () => client };
  const first = await fetchOldMail(connection, null, since, options);
  expect(first.mails.map((m) => m.subject)).toEqual(["Facture 9", "Facture 8"]);
  expect(first).toMatchObject({
    cursor: { uidValidity: "7", before: 8 },
    done: false,
  });
  const second = await fetchOldMail(connection, first.cursor, since, options);
  expect(second.mails.map((m) => m.uid)).toEqual([5, 3]);
  expect(second.done).toBe(true);
  expect(searched).toEqual([since, since]);
  uidValidity = 8n;
  const reset = await fetchOldMail(connection, second.cursor, since, options);
  expect(reset.mails.map((m) => m.uid)).toEqual([9, 8]);
});

test("older Gmail inbox mails follow Gmail's pages after the chosen day", async () => {
  const lists: URL[] = [];
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.href === googleTokenUrl)
      return Response.json({ access_token: "access" });
    if (url.pathname.endsWith("/messages")) {
      lists.push(url);
      return Response.json(
        url.searchParams.get("pageToken")
          ? { messages: [{ id: "old" }] }
          : { messages: [{ id: "new" }], nextPageToken: "p2" },
      );
    }
    const id = url.pathname.split("/").at(-1);
    return Response.json({
      id,
      payload: { headers: [{ name: "Subject", value: `Facture ${id}` }] },
    });
  };
  const gmail = { clientId: "c", clientSecret: "s", refreshToken: "r" };
  const since = new Date("2025-01-01T00:00:00Z");
  const first = await fetchOldGmail(gmail, null, since, { fetch: fetcher });
  expect(first).toMatchObject({ page: "p2", done: false });
  expect(first.mails.map((m) => m.subject)).toEqual(["Facture new"]);
  const last = await fetchOldGmail(gmail, first.page, since, {
    fetch: fetcher,
  });
  expect(last).toMatchObject({ page: null, done: true });
  expect(lists.map((u) => u.searchParams.get("q"))).toEqual([
    "after:1735689600",
    "after:1735689600",
  ]);
  expect(lists[0]?.searchParams.get("labelIds")).toBe("INBOX");
  expect(lists[1]?.searchParams.get("pageToken")).toBe("p2");
});
