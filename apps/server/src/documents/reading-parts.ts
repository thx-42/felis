import { fold } from "./fold.ts";
import { maskFinancial } from "./object-clues.ts";
import { checkpoint } from "./reading-checkpoint.ts";
import type {
  DocumentReading,
  ReadingAgent,
  ReadingOutcome,
} from "./reading-queue.ts";
import { uniquePartyIndex } from "./relations.ts";

function unique<T>(items: T[]) {
  return [
    ...new Map(items.map((item) => [JSON.stringify(item), item])).values(),
  ];
}

type Party = DocumentReading["parties"][number];

function mergedSummary(parts: readonly DocumentReading[]): string {
  let summary = "";
  for (const part of parts) {
    const next = part.summary.trim();
    if (!next || summary.includes(next)) continue;
    const joined = summary ? `${summary} ${next}` : next;
    if (joined.length <= 1000) summary = joined;
  }
  return summary;
}

function latestFollowUp(parts: readonly DocumentReading[]) {
  let followUp: DocumentReading["followUp"] = null;
  for (const part of parts) {
    if (part.followUp !== null) followUp = part.followUp;
  }
  return followUp;
}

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
        const matched = uniquePartyIndex(parties, link.party);
        const party = matched === -1 ? undefined : local[matched];
        if (party) {
          relations.push({
            ...link,
            party: party.name,
            partyId: result.indexOf(party) + 1,
          });
        } else {
          relations.push(link);
        }
        continue;
      }
      const party = local[link.partyId - 1];
      const other = local[(link.toPartyId ?? 0) - 1];
      if (party)
        relations.push({
          ...link,
          party: party.name,
          partyId: result.indexOf(party) + 1,
          ...(other
            ? { toParty: other.name, toPartyId: result.indexOf(other) + 1 }
            : {}),
        });
    }
    previous = current;
  }
  return { parties: result, relations: unique(relations) };
}

/** Combines slices of one long document into a single reading. */
export function mergeReading(
  first: DocumentReading,
  rest: readonly DocumentReading[],
  text: string,
): DocumentReading {
  const parts = [first, ...rest];
  return {
    ...first,
    // A contract is often dated where it is signed, on its last page.
    date: parts.find((part) => part.date !== null)?.date ?? null,
    summary: mergedSummary(parts),
    data: unique(parts.flatMap((part) => part.data)),
    ...mergeParties(parts, text),
    events: unique(parts.flatMap((part) => part.events)),
    followUp: latestFollowUp(parts),
  };
}

/**
 * About sixty pages. A huge export must not ask the model hundreds of times; its
 * whole text stays searchable.
 */
const MAX_PARTS = 8;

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
  const end = Math.min(input.text.length, MAX_PARTS * 19500);
  for (let offset = 0; offset < end; offset += 19500) {
    const part = await read(offset);
    if (!part) return null;
    readerMemberId = part.readerMemberId;
    parts.push(part.reading);
    if (offset + 20000 >= input.text.length) break;
  }
  const [first, ...rest] = parts;
  if (!first) return null;
  return {
    readerMemberId,
    reading: mergeReading(first, rest, input.text),
  };
}
