import { expect, test } from "vitest";
import { telegramChunks } from "./telegram-markdown.ts";

test("Telegram styles use UTF-16 offsets and keep literal HTML as text", () => {
  const [body] = telegramChunks(
    "🐾 **Salut** *toi* [felis](https://example.org) `<b>`",
  );
  expect(body?.text).toBe("🐾 Salut toi felis <b>");
  expect(body?.entities).toEqual([
    { type: "bold", offset: 3, length: 5 },
    { type: "italic", offset: 9, length: 3 },
    { type: "text_link", offset: 13, length: 5, url: "https://example.org" },
    { type: "code", offset: 19, length: 3 },
  ]);
});

test("code blocks keep their formatting across Telegram messages", () => {
  expect(telegramChunks("```ts\nabcdef\n```", 4)).toEqual([
    { text: "abcd", entities: [{ type: "pre", offset: 0, length: 4 }] },
    { text: "ef", entities: [{ type: "pre", offset: 0, length: 2 }] },
  ]);
});
