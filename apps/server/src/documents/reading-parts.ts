import { fold } from "./fold.ts";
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

type Party = DocumentReading["parties"][number];

export function mergeParties(
  parts: Pick<DocumentReading, "parties" | "relations">[],
  text: string,
) {
  const result: Party[] = [];
  const relations: DocumentReading["relations"] = [];
  let previous = new Map<string, Party>();
  for (const [index, { parties, relations: links }] of parts.entries()) {
    const start = index * 19500;
    const overlap = ` ${fold(text.slice(start, start + 500))} `;
    const current = new Map<string, Party>();
    const local = parties.map((party) => {
      const key = JSON.stringify([party.kind, fold(party.name), party.role]);
      const prior = previous.get(key);
      if (prior && overlap.includes(` ${fold(party.name)} `)) {
        prior.data = unique([...prior.data, ...party.data]);
        prior.about ??= party.about;
        previous.delete(key);
        current.set(key, prior);
        return prior;
      } else {
        const copy = { ...party };
        result.push(copy);
        current.set(key, copy);
        return copy;
      }
    });
    for (const link of links) {
      if (link.partyId === undefined) {
        relations.push(link);
        continue;
      }
      const party = local[link.partyId - 1];
      if (party)
        relations.push({
          ...link,
          party: party.name,
          partyId: result.indexOf(party) + 1,
        });
    }
    previous = current;
  }
  return { parties: result, relations: unique(relations) };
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
      ...mergeParties(parts, input.text),
      events: unique(parts.flatMap((part) => part.events)),
      followUp: parts.find((part) => part.followUp)?.followUp ?? null,
    },
  };
}
