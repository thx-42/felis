import type { AddressInfo } from "node:net";
import { SMTPServer } from "smtp-server";

let server: SMTPServer | undefined;

/** Stops the local SMTP server a test started, if any. */
export async function stopSmtp(): Promise<void> {
  await new Promise<void>((done) =>
    server ? server.close(() => done()) : done(),
  );
  server = undefined;
}

/**
 * A real SMTP server on a free local port: it accepts teo@example.test with
 * the password "pw" and hands over the first message it receives.
 */
export async function smtpServer(): Promise<{
  port: number;
  received: Promise<string>;
}> {
  let deliver: (raw: string) => void = () => undefined;
  const received = new Promise<string>((done) => {
    deliver = done;
  });
  server = new SMTPServer({
    secure: false,
    allowInsecureAuth: true,
    disabledCommands: ["STARTTLS"],
    onAuth(auth, _session, callback) {
      if (auth.username === "teo@example.test" && auth.password === "pw") {
        callback(null, { user: auth.username });
      } else callback(new Error("bad login"));
    },
    onData(stream, _session, callback) {
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("end", () => {
        deliver(Buffer.concat(chunks).toString("utf8"));
        callback();
      });
    },
  });
  await new Promise<void>((done) => server?.listen(0, "127.0.0.1", done));
  const address = server.server.address() as AddressInfo;
  return { port: address.port, received };
}
