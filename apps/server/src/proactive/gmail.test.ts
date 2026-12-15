import { expect, test } from "vitest";
import { AppError } from "../errors.ts";
import {
  fetchNewGmail,
  type GmailConnection,
  type GmailState,
  testGmail,
} from "./gmail.ts";
import { googleTokenUrl } from "./google-tokens.ts";

const connection: GmailConnection = {
  clientId: "client-123.apps.googleusercontent.com",
  clientSecret: "GOCSPX-secret",
  refreshToken: "1//refresh",
};

type Routes = {
  token?: () => Response;
  profile?: () => Response;
  history?: (url: URL) => Response;
  message?: (id: string) => Response;
};

/** Answers Google's endpoints by URL; anything unexpected fails loudly. */
function google(routes: Routes): { fetch: typeof fetch; calls: string[] } {
  const calls: string[] = [];
  const fetchImpl: typeof fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    calls.push(url.href);
    if (url.href === googleTokenUrl) {
      return routes.token
        ? routes.token()
        : Response.json({ access_token: "access" });
    }
    if (url.pathname.endsWith("/profile")) {
      if (!routes.profile) throw new Error("Unexpected profile call.");
      return routes.profile();
    }
    if (url.pathname.endsWith("/history")) {
      if (!routes.history) throw new Error("Unexpected history call.");
      return routes.history(url);
    }
    const id = /\/messages\/([^/]+)$/.exec(url.pathname)?.[1];
    if (id && routes.message) {
      return routes.message(decodeURIComponent(id));
    }
    throw new Error(`Unexpected request: ${url.href}`);
  };
  return { fetch: fetchImpl, calls };
}

/** One page of history: one entry per list of ids, numbered from `firstEntry`. */
function historyPage(
  historyId: string,
  entries: string[][],
  nextPageToken?: string,
  firstEntry = 1001,
): Response {
  return Response.json({
    historyId,
    ...(nextPageToken ? { nextPageToken } : {}),
    history: entries.map((ids, index) => ({
      id: String(firstEntry + index),
      messagesAdded: ids.map((id) => ({
        message: { id, threadId: id, labelIds: ["INBOX"] },
      })),
    })),
  });
}

function fullMessage(
  id: string,
  historyId: string,
  headers: Array<{ name: string; value: string }>,
  text: string,
  attachment?: { filename: string; contentType: string; size: number },
): Response {
  const parts: unknown[] = [
    { mimeType: "text/plain", body: { data: text, size: text.length } },
  ];
  if (attachment) {
    parts.push({
      mimeType: attachment.contentType,
      filename: attachment.filename,
      body: { data: "aGVsbG8=", size: attachment.size },
    });
  }
  return Response.json({
    id,
    historyId,
    payload: { mimeType: "multipart/mixed", headers, parts },
  });
}

const profile =
  (historyId: string, messagesTotal = 7) =>
  () =>
    Response.json({ historyId, messagesTotal });

test("records the profile cursor without returning old mail", async () => {
  const { fetch, calls } = google({ profile: profile("1000") });
  const result = await fetchNewGmail(connection, null, { fetch });
  expect(result).toEqual({ state: { historyId: "1000" }, mails: [] });
  expect(calls).toEqual([
    googleTokenUrl,
    "https://gmail.googleapis.com/gmail/v1/users/me/profile",
  ]);
});

test("reads new mails with decoded bodies and attachments", async () => {
  const state: GmailState = { historyId: "1000" };
  const first = fullMessage(
    "m1",
    "101",
    [
      { name: "From", value: "Bob <bob@example.com>" },
      { name: "To", value: "teo@example.com" },
      { name: "Subject", value: "Hello" },
      { name: "Message-ID", value: "<hello@example.com>" },
      { name: "Date", value: "Wed, 03 Dec 2025 10:00:00 +0000" },
    ],
    // "Hello Teo", base64url.
    "SGVsbG8gVGVv",
  );
  const second = fullMessage(
    "m2",
    "102",
    [
      { name: "from", value: "Alice <alice@example.com>" },
      { name: "SUBJECT", value: "Rapport" },
      { name: "message-id", value: "<rapport@example.com>" },
      { name: "date", value: "Wed, 03 Dec 2025 11:00:00 +0000" },
    ],
    // "Voici le fichier.", base64url.
    "Vm9pY2kgbGUgZmljaGllci4",
    { filename: "notes.txt", contentType: "text/plain", size: 5 },
  );
  const { fetch } = google({
    profile: profile("5000"),
    history: () => historyPage("2000", [["m1", "m2"]]),
    message: (id) => (id === "m1" ? first : second),
  });
  const result = await fetchNewGmail(connection, state, { fetch });
  expect(result.mails[0]).toEqual({
    uid: 0,
    messageId: "<hello@example.com>",
    from: "Bob <bob@example.com>",
    to: "teo@example.com",
    subject: "Hello",
    date: "2025-12-03T10:00:00.000Z",
    text: "Hello Teo",
    attachments: [],
  });
  expect(result.mails[1]).toMatchObject({
    uid: 0,
    from: "Alice <alice@example.com>",
    subject: "Rapport",
    text: "Voici le fichier.",
    attachments: [
      { filename: "notes.txt", contentType: "text/plain", size: 5 },
    ],
  });
  expect(result.state).toEqual({ historyId: "2000" });
});

test("starts from the profile when the history cursor is too old", async () => {
  const { fetch } = google({
    profile: profile("3000"),
    history: () => new Response(null, { status: 404 }),
  });
  const result = await fetchNewGmail(connection, { historyId: "1" }, { fetch });
  expect(result).toEqual({ state: { historyId: "3000" }, mails: [] });
});

test("refuses a token Google rejects", async () => {
  const rejected = await fetchNewGmail(connection, null, {
    fetch: google({
      token: () => Response.json({ error: "invalid_grant" }, { status: 400 }),
    }).fetch,
  }).catch((error: unknown) => error);
  expect(rejected).toBeInstanceOf(AppError);
  expect(rejected).toMatchObject({ code: "GOOGLE_REFUSED" });

  const malformed = await fetchNewGmail(connection, null, {
    fetch: google({ token: () => Response.json({}) }).fetch,
  }).catch((error: unknown) => error);
  expect(malformed).toBeInstanceOf(AppError);
  expect(malformed).toMatchObject({ code: "GOOGLE_REFUSED" });
});

test("stops at max and resumes after the last read message", async () => {
  const subjects = new Map([
    ["m1", "One"],
    ["m2", "Two"],
    ["m3", "Three"],
  ]);
  const { fetch, calls } = google({
    history: (url) =>
      url.searchParams.get("pageToken")
        ? historyPage("9000", [["m3"]], undefined, 1003)
        : historyPage("9000", [["m1"], ["m2"]], "page-2"),
    // m2 was changed after m3 arrived: its own history id is past m3's.
    message: (id) =>
      fullMessage(
        id,
        id === "m2" ? "1005" : `100${id.slice(1)}`,
        [{ name: "Subject", value: subjects.get(id) ?? "" }],
        "SGVsbG8gVGVv",
      ),
  });
  const result = await fetchNewGmail(
    connection,
    { historyId: "1000" },
    { fetch, max: 2 },
  );
  expect(result.mails.map((mail) => mail.subject)).toEqual(["One", "Two"]);
  // The cursor stops on the arrival of the last mail read, not on its change.
  expect(result.state).toEqual({ historyId: "1002" });
  expect(calls.filter((url) => url.includes("/messages/"))).toHaveLength(2);
});

test("an entry with several arrivals is read whole, then the cursor passes it", async () => {
  const { fetch } = google({
    history: () => historyPage("9000", [["m1", "m2"], ["m3"]]),
    message: (id) => fullMessage(id, "1009", [], "SGVsbG8gVGVv"),
  });
  const result = await fetchNewGmail(
    connection,
    { historyId: "1000" },
    { fetch, max: 1 },
  );
  expect(result.mails).toHaveLength(2);
  expect(result.state).toEqual({ historyId: "1001" });
});

test("counts the mailbox's messages", async () => {
  const { fetch } = google({ profile: profile("4000", 12) });
  expect(await testGmail(connection, { fetch })).toEqual({ messages: 12 });
});

test("reports an unreachable Gmail", async () => {
  const error = await fetchNewGmail(connection, null, {
    fetch: google({ profile: () => new Response(null, { status: 500 }) }).fetch,
  }).catch((failure: unknown) => failure);
  expect(error).toBeInstanceOf(AppError);
  expect(error).toMatchObject({ code: "GMAIL_UNREACHABLE" });
});
