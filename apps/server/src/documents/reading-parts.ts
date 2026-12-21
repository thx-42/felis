import { maskFinancial } from "./object-clues.ts";
import { checkpoint } from "./reading-checkpoint.ts";
import type {
  DocumentReading,
  ReadingAgent,
  ReadingOutcome,
} from "./reading-queue.ts";

function unique<T>(items: T[]) {
  return [
    ...new Map(items.map((item) => [JSON.stringify(item), item])).values(),
  ];
}

/** Read with overlap so that a line at the boundary retains its context. */
export async function readParts(
  reader: ReadingAgent,
  input: Parameters<ReadingAgent>[0],
): Promise<ReadingOutcome | null> {
  if (input.text.length <= 20000) return reader(input);
  input = { ...input, text: maskFinancial(input.text) };
  const read = checkpoint(reader, input);
  const parts: DocumentReading[] = [];
  let readerMemberId = "";
  for (let offset = 0; offset < input.text.length; offset += 19500) {
    const part = await read(offset);
    if (!part) return null;
    readerMemberId = part.readerMemberId;
    parts.push(part.reading);
    if (offset + 20000 >= input.text.length) break;
  }
  const first = parts[0];
  if (!first) return null;
  return {
    readerMemberId,
    reading: {
      ...first,
      data: unique(parts.flatMap((part) => part.data)),
      parties: unique(parts.flatMap((part) => part.parties)),
      relations: unique(parts.flatMap((part) => part.relations)),
      events: unique(parts.flatMap((part) => part.events)),
      followUp: parts.find((part) => part.followUp)?.followUp ?? null,
    },
  };
}
