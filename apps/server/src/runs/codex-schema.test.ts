import { expect, test } from "vitest";
import { z } from "zod";
import { modelReadingSchema } from "../documents/reading-types.ts";
import { codexSchema } from "./codex-schema.ts";

/** Every object that leaves a field out of `required`, which ChatGPT refuses. */
function optionalFields(value: unknown): string[] {
  if (typeof value !== "object" || value === null) return [];
  const { properties, required } = value as Record<string, unknown>;
  const always = Array.isArray(required) ? required : [];
  const missing =
    typeof properties === "object" && properties !== null
      ? Object.keys(properties).filter((key) => !always.includes(key))
      : [];
  return [...missing, ...Object.values(value).flatMap(optionalFields)];
}

test("a file's reading asks ChatGPT for every field", () => {
  expect(optionalFields(z.toJSONSchema(modelReadingSchema))).not.toEqual([]);
  expect(optionalFields(codexSchema(modelReadingSchema))).toEqual([]);
});

test("a field that was optional may be null, the others may not", () => {
  const schema = codexSchema(
    z.object({ properties: z.string(), other: z.number().optional() }),
  );
  expect(schema).toMatchObject({
    properties: {
      properties: { type: "string" },
      other: { anyOf: [{ type: "number" }, { type: "null" }] },
    },
    required: ["properties", "other"],
  });
});
