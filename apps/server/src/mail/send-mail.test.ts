// Sending mail: SMTP against a real local server, Gmail's API answered by a
// stand-in for Google (D-303).
import { simpleParser } from "mailparser";
import { afterEach, expect, test } from "vitest";
import { sendMail } from "./send-mail.ts";
import { smtpServer, stopSmtp } from "./testing-smtp.ts";

afterEach(() => stopSmtp());

const mail = {
  to: "caf@example.test",
  subject: "Pièce manquante",
  text: "Voici l'attestation.",
  attachments: [
    {
      filename: "attestation.txt",
      content: new TextEncoder().encode("Attestation"),
      contentType: "text/plain",
    },
  ],
};

const imap = (port: number | null) => ({
  kind: "imap" as const,
  host: "127.0.0.1",
  port: 993,
  secure: true,
  user: "teo@example.test",
  password: "{{vault:pw}}",
  mailbox: "INBOX",
  everyMinutes: 5 as const,
  ...(port !== null && { smtp: { host: "127.0.0.1", port, secure: false } }),
});

test("an IMAP account sends through its SMTP server, with the attachment", async () => {
  const { port, received } = await smtpServer();
  await sendMail(imap(port), () => "pw", mail);
  const parsed = await simpleParser(await received);
  expect(parsed.subject).toBe("Pièce manquante");
  expect(parsed.from?.text).toBe("teo@example.test");
  expect(parsed.attachments.map((one) => one.filename)).toEqual([
    "attestation.txt",
  ]);
});

test("a server without TLS never receives the password", async () => {
  const { port, logins } = await smtpServer({ starttls: false });
  await expect(sendMail(imap(port), () => "pw", mail)).rejects.toMatchObject({
    code: "MAIL_SEND_FAILED",
  });
  expect(logins).toEqual([]);
});

test("an account without a sending server says how to add one", async () => {
  await expect(sendMail(imap(null), () => "pw", mail)).rejects.toMatchObject({
    code: "MAIL_CANNOT_SEND",
  });
});

test("Gmail sends the raw message, and asks to sign in again without the right", async () => {
  const sent: string[] = [];
  let status = 200;
  const google: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.includes("oauth2")) {
      return Response.json({ access_token: "token" });
    }
    sent.push(String(init?.body));
    return new Response("{}", { status });
  };
  const gmail = {
    kind: "gmail" as const,
    user: "teo@gmail.test",
    password: "{{vault:refresh}}",
    google: { clientId: "id", clientSecret: "{{vault:secret}}" },
    everyMinutes: 5 as const,
  };
  await sendMail(gmail, (ref) => ref, mail, { fetch: google });
  const raw = JSON.parse(sent[0] ?? "{}").raw as string;
  const parsed = await simpleParser(Buffer.from(raw, "base64url"));
  expect(parsed.to && "text" in parsed.to ? parsed.to.text : "").toBe(
    "caf@example.test",
  );
  status = 403;
  await expect(
    sendMail(gmail, (ref) => ref, mail, { fetch: google }),
  ).rejects.toMatchObject({ code: "MAIL_CANNOT_SEND" });
});
