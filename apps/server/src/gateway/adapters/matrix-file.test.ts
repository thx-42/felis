import { decodeBase64, encodeUnpaddedBase64 } from "matrix-js-sdk";
import { expect, test } from "vitest";
import {
  decryptMatrixAttachment,
  encryptMatrixAttachment,
} from "./matrix-file.ts";

test("matrix: encrypts attachments with v2 AES-CTR and a matching hash", async () => {
  const bytes = Buffer.from("rapport confidentiel");
  const { bytes: ciphertext, encryptedFile } =
    await encryptMatrixAttachment(bytes);
  expect(Buffer.from(ciphertext).equals(bytes)).toBe(false);
  expect(encryptedFile.v).toBe("v2");
  expect(encryptedFile.key).toMatchObject({
    kty: "oct",
    alg: "A256CTR",
    key_ops: ["encrypt", "decrypt"],
    ext: true,
  });
  expect(decodeBase64(encryptedFile.iv)).toHaveLength(16);
  expect(encryptedFile.hashes.sha256).toBe(
    encodeUnpaddedBase64(
      new Uint8Array(await crypto.subtle.digest("SHA-256", ciphertext)),
    ),
  );
  const key = await crypto.subtle.importKey(
    "raw",
    decodeBase64(encryptedFile.key.k),
    { name: "AES-CTR" },
    false,
    ["decrypt"],
  );
  const plaintext = await crypto.subtle.decrypt(
    {
      name: "AES-CTR",
      counter: decodeBase64(encryptedFile.iv),
      length: 64,
    },
    key,
    ciphertext,
  );
  expect(Buffer.from(plaintext).toString()).toBe("rapport confidentiel");
  const decrypted = await decryptMatrixAttachment(ciphertext, {
    ...encryptedFile,
    url: "mxc://example.org/abc",
  });
  expect(Buffer.from(decrypted).toString()).toBe("rapport confidentiel");
});
