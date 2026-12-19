import type { MessageEntity } from "grammy/types";
import { marked, type Token, type Tokens } from "marked";
import { chunkText } from "./shared.ts";

export type TelegramText = { text: string; entities: MessageEntity[] };

function style(
  token: Token,
  offset: number,
  length: number,
): MessageEntity | undefined {
  const range = { offset, length };
  switch (token.type) {
    case "heading":
    case "strong":
      return { ...range, type: "bold" };
    case "em":
      return { ...range, type: "italic" };
    case "del":
      return { ...range, type: "strikethrough" };
    case "blockquote":
      return { ...range, type: "blockquote" };
    case "codespan":
      return { ...range, type: "code" };
    case "code":
      return { ...range, type: "pre" };
    case "link": {
      const url = token.href;
      if (/^https?:\/\//i.test(url) && URL.canParse(url))
        return { ...range, type: "text_link", url };
    }
  }
}

function append(out: TelegramText, tokens: Token[]): void {
  for (const token of tokens) {
    const offset = out.text.length;
    if (token.type === "list") {
      const list = token as Tokens.List;
      list.items.forEach((item, index) => {
        if (index) out.text += "\n";
        out.text += list.ordered ? `${Number(list.start) + index}. ` : "• ";
        append(out, item.tokens);
      });
    } else if (token.type === "br") out.text += "\n";
    else if ("tokens" in token && token.tokens) append(out, token.tokens);
    else if (
      ["code", "codespan", "escape"].includes(token.type) &&
      "text" in token
    )
      out.text += token.text;
    else out.text += token.raw;

    const length = out.text.slice(offset).trimEnd().length;
    const entity = style(token, offset, length);
    if (entity && length) out.entities.push(entity);
    if (token.raw.endsWith("\n") && !out.text.endsWith("\n")) out.text += "\n";
  }
}

/** Telegram uses UTF-16 offsets, as do String.length and chunkText. */
export function telegramChunks(markdown: string, limit = 4000): TelegramText[] {
  const out: TelegramText = { text: "", entities: [] };
  append(out, marked.lexer(markdown));
  out.entities.sort((a, b) => a.offset - b.offset || b.length - a.length);
  let start = 0;
  return chunkText(out.text, limit).map((text) => {
    const end = start + text.length;
    const entities = out.entities.flatMap((entity) => {
      const left = Math.max(start, entity.offset);
      const right = Math.min(end, entity.offset + entity.length);
      return left < right
        ? [{ ...entity, offset: left - start, length: right - left }]
        : [];
    });
    start = end;
    return { text, entities };
  });
}
