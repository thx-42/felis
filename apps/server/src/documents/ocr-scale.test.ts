import { createCanvas, loadImage } from "@napi-rs/canvas";
import { expect, test } from "vitest";
import { enlarged } from "./ocr-scale.ts";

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
