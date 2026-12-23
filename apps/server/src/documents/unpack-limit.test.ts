import { zipSync } from "fflate";
import { expect, test } from "vitest";
import { assertUnpacks } from "./unpack-limit.ts";

const mebibyte = 1024 * 1024;
const refused = { code: "DOCUMENT_UNREADABLE" };

test("an archive is refused past the limit, whatever size it declares", async () => {
  const zip = zipSync({ "word/document.xml": new Uint8Array(4 * mebibyte) });
  expect(zip.length).toBeLessThan(mebibyte / 10);
  await expect(assertUnpacks(zip, 5 * mebibyte)).resolves.toBeUndefined();
  await expect(assertUnpacks(zip, mebibyte)).rejects.toMatchObject(refused);

  // Its directory now claims ten bytes; what it unpacks to does not change.
  const view = Buffer.from(zip.buffer, zip.byteOffset, zip.byteLength);
  const directory = view.indexOf(Buffer.from([0x50, 0x4b, 1, 2]));
  view.writeUInt32LE(10, directory + 24);
  await expect(assertUnpacks(zip, mebibyte)).rejects.toMatchObject(refused);
});
