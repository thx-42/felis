import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { resources } from "./resources.ts";

const root = join(import.meta.dirname, "..");
const plural = /_(?:zero|one|two|few|many|other)$/;

const code = readdirSync(root, { recursive: true, encoding: "utf8" })
  .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path))
  .map((path) => readFileSync(join(root, path), "utf8"))
  .join("\n");
const found = (pattern: RegExp) => [
  ...new Set([...code.matchAll(pattern)].map(([, part = ""]) => part)),
];

const written = new Set(found(/["'`](?:\w+:)?([\w.?-]+)["'`]/g));
/** « `goals:form.efforts.${effort}` » reaches all that starts alike. */
const starts = found(/`(?:\w+:)?([\w-]+[\w.-]*)\$\{/g);
/** « `${kind}.title` » reaches all that ends alike. */
const ends = found(/`\$\{\w+\}(\.[\w.-]+)`/g);

function keysOf(texts: object, prefix = ""): string[] {
  return Object.entries(texts).flatMap(([name, value]) =>
    typeof value === "string"
      ? [`${prefix}${name}`.replace(plural, "")]
      : keysOf(value, `${prefix}${name}.`),
  );
}

/** `t("studio.preset", { returnObjects: true })` reaches a whole group. */
const inGroup = (key: string) =>
  key
    .split(".")
    .some(
      (_, at, parts) => at > 1 && written.has(parts.slice(0, at).join(".")),
    );

/** Groups named by one word, which any word of the code would match. */
const oneWordGroups = ["avatar:style"];

const shown = (key: string) =>
  written.has(key) ||
  inGroup(key) ||
  starts.some((start) => key.startsWith(start)) ||
  ends.some((end) => key.endsWith(end));

/** The demonstration picks its own by lists of ids: it is left aside. */
const { showcase: _, ...catalogs } = resources.fr;

test("every text of the catalogs is shown somewhere", () => {
  const unused = Object.entries(catalogs).flatMap(([namespace, texts]) =>
    [...new Set(keysOf(texts))]
      .filter((key) => !shown(key))
      .map((key) => `${namespace}:${key}`)
      .filter((key) => !oneWordGroups.some((at) => key.startsWith(`${at}.`))),
  );
  expect(unused).toEqual([]);
});
