import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getCACertificates, setDefaultCACertificates } from "node:tls";
import { SMTPServer } from "smtp-server";

let certificate: { key: string; cert: string } | undefined;

/** A one-day certificate for localhost, made once and trusted by this test process only. */
function localhostCertificate(): { key: string; cert: string } {
  if (certificate) return certificate;
  const dir = mkdtempSync(join(tmpdir(), "felis-smtp-"));
  try {
    const key = join(dir, "key.pem");
    const cert = join(dir, "cert.pem");
    execFileSync(
      "openssl",
      [
        ...[
          "req",
          "-x509",
          "-newkey",
          "ec",
          "-pkeyopt",
          "ec_paramgen_curve:prime256v1",
          "-nodes",
          "-days",
          "1",
        ],
        ...["-keyout", key, "-out", cert, "-subj", "/CN=localhost"],
        ...["-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1"],
      ],
      { stdio: "ignore" },
    );
    const pair = {
      key: readFileSync(key, "utf8"),
      cert: readFileSync(cert, "utf8"),
    };
    setDefaultCACertificates([...getCACertificates("default"), pair.cert]);
    certificate = pair;
    return pair;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

let server: SMTPServer | undefined;

/** Stops the local SMTP server a test started, if any. */
export async function stopSmtp(): Promise<void> {
  await new Promise<void>((done) =>
    server ? server.close(() => done()) : done(),
  );
  server = undefined;
}

/**
 * A real SMTP server on a free local port, with STARTTLS: it accepts teo@example.test with
 * the password "pw" and hands over the first message it receives.
 */
export async function smtpServer(options = { starttls: true }): Promise<{
  port: number;
  received: Promise<string>;
  logins: string[];
}> {
  const logins: string[] = [];
  let deliver: (raw: string) => void = () => undefined;
  const received = new Promise<string>((done) => {
    deliver = done;
  });
  server = new SMTPServer({
    secure: false,
    ...(options.starttls
      ? localhostCertificate()
      : { disabledCommands: ["STARTTLS"], allowInsecureAuth: true }),
    onAuth(auth, _session, callback) {
      logins.push(auth.username ?? "");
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
  return { port: address.port, received, logins };
}
