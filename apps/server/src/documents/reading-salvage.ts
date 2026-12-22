import { dossierEventSchema } from "@felis/shared";
import { z } from "zod";
import {
  followUpSchema,
  modelDataSchema,
  modelPartySchema,
  modelReadingSchema,
  modelRelationSchema,
  readDataSchema,
} from "./reading-types.ts";

type Loose = Record<string, unknown>;

const object = z.record(z.string(), z.unknown());

/** DD/MM/YYYY, as documents write it, to the ISO date the reading wants. */
function isoDate(value: string): string {
  const match = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(value);
  if (!match) return value;
  const [, day = "", month = "", year = ""] = match;
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

/** The same value, said as the field expects it. */
function variants(value: unknown): unknown[] {
  if (typeof value === "string") {
    const text = value.trim();
    return [value, isoDate(text), text.slice(0, 300), text.slice(0, 40)];
  }
  if (typeof value !== "number") return [value];
  const percent = value > 0 && value < 1 ? value * 100 : value;
  return [value, Math.round(percent), String(value)];
}

/** Keeps what fits each field; an unfit one is emptied, or left out. */
function fields(schema: z.ZodObject, value: unknown): Loose | undefined {
  const parsed = object.safeParse(value);
  if (!parsed.success) return undefined;
  const kept: Loose = {};
  for (const [key, field] of Object.entries(schema.shape)) {
    const fits = (one: unknown) => z.safeParse(field, one).success;
    const found = variants(parsed.data[key]).find(fits);
    if (found !== undefined) kept[key] = found;
    else if (fits(null)) kept[key] = null;
    else if (fits("")) kept[key] = "";
  }
  return kept;
}

function item(schema: z.ZodObject, value: unknown): Loose | undefined {
  const kept = fields(schema, value);
  return kept && schema.safeParse(kept).success ? kept : undefined;
}

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const items = (schema: z.ZodObject, value: unknown): Loose[] =>
  list(value).flatMap((one): Loose[] => {
    const found = item(schema, one);
    return found ? [found] : [];
  });

/** Parties, and where each one of the answer now stands: relations follow. */
function parties(value: unknown) {
  const kept: Loose[] = [];
  const places = new Map<unknown, number>();
  for (const [index, one] of list(value).entries()) {
    const parsed = object.safeParse(one);
    if (!parsed.success) continue;
    const data = items(modelDataSchema, parsed.data.data);
    const found = item(modelPartySchema, { ...parsed.data, data });
    if (found) places.set(index + 1, kept.push(found));
  }
  return { kept, places };
}

/**
 * One field out of format loses that field or that entry, not the whole paid
 * reading. Without a type and a summary the answer still fails its schema.
 */
export function salvageReading(raw: unknown): unknown {
  if (modelReadingSchema.safeParse(raw).success) return raw;
  const parsed = object.safeParse(raw);
  if (!parsed.success) return raw;
  const { data, events, relations, followUp } = parsed.data;
  const { kept, places } = parties(parsed.data.parties);
  const moved = items(modelRelationSchema, relations).flatMap((relation) => {
    const partyId = places.get(relation.partyId);
    if (partyId === undefined) return [];
    return [
      { ...relation, partyId, toPartyId: places.get(relation.toPartyId) },
    ];
  });
  return {
    ...fields(modelReadingSchema, parsed.data),
    data: items(readDataSchema, data),
    events: items(dossierEventSchema, events),
    relations: moved,
    parties: kept,
    followUp: item(followUpSchema, followUp) ?? null,
  };
}
