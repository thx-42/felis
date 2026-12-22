import { expect, test } from "vitest";
import { extractText } from "./extract.ts";

test("reads a mail's attached invoice and reports attachments it cannot read", async () => {
  const bytes = Buffer.from(
    [
      "From: a@example.test",
      "To: b@example.test",
      "Subject: Facture",
      "Date: Mon, 1 Jan 2024 12:00:00 +0000",
      "MIME-Version: 1.0",
      "Content-Type: multipart/mixed; boundary=part",
      "",
      "--part",
      "Content-Type: text/plain",
      "",
      "Voici la facture.",
      "--part",
      "Content-Type: text/plain",
      "Content-Disposition: attachment; filename=facture.txt",
      "",
      "Facture F-9 total 100 EUR",
      "--part",
      "Content-Type: application/zip",
      "Content-Disposition: attachment; filename=archive.zip",
      "Content-Transfer-Encoding: base64",
      "",
      "UEsDBAo=",
      "--part--",
      "",
    ].join("\r\n"),
  );
  const result = await extractText({
    bytes,
    name: "message.eml",
    mediaType: "",
  });
  expect(result?.method).toBe("email");
  expect(result?.text).toContain("facture.txt");
  expect(result?.text).toContain("Facture F-9 total 100 EUR");
  expect(result?.unread).toEqual(["attachment archive.zip"]);
  expect(result?.text).toContain("[unread: attachment archive.zip]");
});
