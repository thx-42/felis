import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";

/** A compose file without its comments, which differ on purpose. */
const settings = async (file: string) =>
  (await readFile(file, "utf8"))
    .split("\n")
    .filter((line) => !line.startsWith("#"))
    .join("\n");

test("the nightly compose file differs only by the tag it follows", async () => {
  expect(await settings("compose.nightly.yaml")).toBe(
    (await settings("compose.yaml")).replaceAll(
      "FELIS_TAG:-latest",
      "FELIS_TAG:-nightly",
    ),
  );
});
