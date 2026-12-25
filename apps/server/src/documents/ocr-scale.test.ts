import { createCanvas, loadImage } from "@napi-rs/canvas";
import { expect, test } from "vitest";
import { assertDecodable, enlarged } from "./ocr-scale.ts";

const png = (width: number, height: number) =>
  createCanvas(width, height).encode("png");

async function size(bytes: Uint8Array) {
  const { width, height } = await loadImage(Buffer.from(bytes));
  return [width, height];
}

test("a small scan is drawn twice as large before it is read", async () => {
  const larger = await enlarged(await png(960, 1350));
  expect(larger && (await size(larger))).toEqual([1920, 2700]);
});

test("a large image and an unreadable one are left as they are", async () => {
  expect(await enlarged(await png(2500, 1800))).toBeNull();
  expect(await enlarged(Buffer.from("not an image"))).toBeNull();
});

test("an image of a few kilobytes declaring gigabytes is not decoded", async () => {
  const bomb = await png(8, 8);
  bomb.writeUInt32BE(30_000, 16);
  bomb.writeUInt32BE(30_000, 20);
  const decode = () => {
    throw new Error("decoded");
  };
  expect(await enlarged(bomb, decode)).toBeNull();
  // Nor by the engine that reads it next.
  expect(() => assertDecodable(bomb)).toThrow();
  expect(() => assertDecodable(Buffer.from("not an image"))).not.toThrow();
});
