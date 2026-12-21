import { documentPartySchema } from "@felis/shared";
import { expect, test } from "vitest";
import { modelPartySchema } from "./reading-types.ts";

test("only legacy facts can omit confidence", () => {
  const fact = { key: "city", value: "Example", where: "header" };
  const party = { name: "Ada Example", kind: "person", data: [fact] };
  expect(documentPartySchema.parse(party).data[0]?.confidence).toBeUndefined();
  expect(modelPartySchema.safeParse(party).success).toBe(false);
  expect(
    modelPartySchema.safeParse({ ...party, data: [{ ...fact, confidence: 0 }] })
      .success,
  ).toBe(true);
});
