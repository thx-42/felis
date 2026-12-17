import { expect, test } from "vitest";
import { withoutBytes } from "./recorder.ts";

test("a picture sent to a model is kept as its size, never its bytes", () => {
  const base64 = "A".repeat(4000);
  const message = {
    role: "user",
    content: [
      { type: "text", text: "Regarde." },
      { type: "file", mediaType: "image/png", data: new Uint8Array(2048) },
      { type: "file", mediaType: "image/jpeg", data: base64 },
    ],
  };
  expect(withoutBytes(message)).toEqual({
    role: "user",
    content: [
      { type: "text", text: "Regarde." },
      { type: "file", mediaType: "image/png", data: "[2048 bytes]" },
      { type: "file", mediaType: "image/jpeg", data: "[3000 bytes]" },
    ],
  });
});
