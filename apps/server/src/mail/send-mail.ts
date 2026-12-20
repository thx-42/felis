import type { GmailSensorConfig, ImapSensorConfig } from "@felis/shared";
import { createTransport } from "nodemailer";
import { AppError } from "../errors.ts";
import { accessToken, gmailApiUrl } from "../proactive/gmail.ts";

/** A mail the agent sends: no secret, only what the decider was shown. */
export type OutgoingMail = {
  to: string;
  subject: string;
  text: string;
  attachments: { filename: string; content: Uint8Array; contentType: string }[];
};

type Resolve = (reference: string) => string;
const timeoutMs = 30_000;

function refused(cause: unknown, host: string): AppError {
  return new AppError("MAIL_SEND_FAILED", "common:errors.mailSendFailed", {
    params: { host },
    cause,
  });
}

const attachmentsOf = (mail: OutgoingMail) =>
  mail.attachments.map((one) => ({
    filename: one.filename,
    content: Buffer.from(one.content),
    contentType: one.contentType,
  }));

/** Through the account's own SMTP server, with its IMAP login (D-303). */
async function sendSmtp(
  config: ImapSensorConfig,
  resolve: Resolve,
  mail: OutgoingMail,
): Promise<void> {
  if (!config.smtp) {
    throw new AppError("MAIL_CANNOT_SEND", "common:errors.mailNoSmtp", {
      params: { user: config.user },
    });
  }
  const transport = createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    // Without implicit TLS, STARTTLS is required: the password never goes in clear.
    requireTLS: !config.smtp.secure,
    auth: { user: config.user, pass: resolve(config.password) },
    connectionTimeout: timeoutMs,
    greetingTimeout: timeoutMs,
    socketTimeout: timeoutMs,
  });
  try {
    await transport.sendMail({
      from: config.user,
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      attachments: attachmentsOf(mail),
    });
  } catch (error) {
    throw refused(error, config.smtp.host);
  } finally {
    transport.close();
  }
}

/** The message as Gmail wants it: RFC 822, base64url. */
async function rawMessage(from: string, mail: OutgoingMail): Promise<string> {
  const built = await createTransport({
    streamTransport: true,
    buffer: true,
  }).sendMail({
    from,
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    attachments: attachmentsOf(mail),
  });
  const message = built.message;
  if (!Buffer.isBuffer(message)) {
    throw refused(new Error("no message built"), "gmail.googleapis.com");
  }
  return message.toString("base64url");
}

/** Through Gmail's API, with the send right granted at sign-in (D-303). */
async function sendGmail(
  config: GmailSensorConfig,
  resolve: Resolve,
  mail: OutgoingMail,
  fetcher: typeof fetch,
): Promise<void> {
  const token = await accessToken(
    {
      clientId: config.google.clientId,
      clientSecret: resolve(config.google.clientSecret),
      refreshToken: resolve(config.password),
    },
    fetcher,
  );
  const response = await fetcher(`${gmailApiUrl}/messages/send`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ raw: await rawMessage(config.user, mail) }),
    signal: AbortSignal.timeout(timeoutMs),
  }).catch((error: unknown) => {
    throw refused(error, "gmail.googleapis.com");
  });
  if (response.status === 403) {
    throw new AppError("MAIL_CANNOT_SEND", "common:errors.gmailNoSend", {
      params: { user: config.user },
    });
  }
  if (!response.ok) {
    throw refused(new Error(`HTTP ${response.status}`), "gmail.googleapis.com");
  }
}

/** Sends from a mail account; secrets are resolved here, at the call only. */
export function sendMail(
  config: ImapSensorConfig | GmailSensorConfig,
  resolve: Resolve,
  mail: OutgoingMail,
  options?: { fetch?: typeof fetch },
): Promise<void> {
  return config.kind === "gmail"
    ? sendGmail(config, resolve, mail, options?.fetch ?? fetch)
    : sendSmtp(config, resolve, mail);
}
