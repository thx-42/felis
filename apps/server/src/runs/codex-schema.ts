import { z } from "zod";

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function strict(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(strict);
  if (!isObject(value)) return value;
  const { properties, required, ...rest } = value;
  const kept: Json = Object.fromEntries(
    Object.entries(rest).map(([key, one]) => [key, strict(one)]),
  );
  if (!isObject(properties))
    return {
      ...kept,
      ...(properties === undefined ? {} : { properties }),
      ...(required === undefined ? {} : { required }),
    };
  const always = new Set(Array.isArray(required) ? required : []);
  kept.properties = Object.fromEntries(
    Object.entries(properties).map(([key, one]) => [
      key,
      always.has(key)
        ? strict(one)
        : { anyOf: [strict(one), { type: "null" }] },
    ]),
  );
  kept.required = Object.keys(properties);
  return kept;
}

/**
 * ChatGPT refuses a whole request whose schema leaves one field optional: such
 * a field is asked for all the same, and may be null.
 */
export function codexSchema(schema: z.ZodType): unknown {
  return strict(z.toJSONSchema(schema));
}
