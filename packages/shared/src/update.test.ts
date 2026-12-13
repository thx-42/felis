import { expect, test } from "vitest";
import { isNewer, updateManifestSchema } from "./update.ts";

test("a version is later by its numbers, never from a development build", () => {
  expect(isNewer("1.10.0", "1.9.9")).toBe(true);
  expect(isNewer("v2.0.0", "1.9.9")).toBe(true);
  expect(isNewer("1.4.0", "1.4.0")).toBe(false);
  expect(isNewer("1.3.9", "1.4.0")).toBe(false);
  expect(isNewer("1.4.0", "dev")).toBe(false);
});

test("a manifest from a later felis still reads: its new icon is a star", () => {
  const digest = `sha256:${"a".repeat(64)}`;
  const manifest = updateManifestSchema.parse({
    version: "1.5.0",
    images: { felis: digest, computer: digest },
    highlights: [{ icon: "rocket", text: { fr: "Plus rapide" } }],
    somethingNew: true,
  });
  expect(manifest.highlights[0]?.icon).toBe("star");
});
