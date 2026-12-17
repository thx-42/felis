import { expect, test } from "vitest";
import {
  channelOf,
  fromSources,
  isNewer,
  updateManifestSchema,
  versionSchema,
} from "./update.ts";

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

test("a nightly comes after the release before it and before its own", () => {
  const nightly = "0.5.0-nightly.202612150305";
  expect(isNewer(nightly, "0.4.0")).toBe(true);
  expect(isNewer("0.5.0", nightly)).toBe(true);
  expect(isNewer("0.5.0-nightly.202612160000", nightly)).toBe(true);
  expect(isNewer("0.4.1", nightly)).toBe(false);
  expect(channelOf(nightly)).toBe("nightly");
  expect(versionSchema.safeParse(nightly).success).toBe(true);
});

test("tells felis run from its sources from a release or a nightly", () => {
  expect(fromSources("dev")).toBe(true);
  expect(fromSources("0.0.0")).toBe(true);
  expect(fromSources("0.4.0")).toBe(false);
  expect(fromSources("0.5.0-nightly.202612150305")).toBe(false);
});
