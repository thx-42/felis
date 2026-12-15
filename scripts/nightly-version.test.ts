import { expect, test } from "vitest";
import { isNewer } from "../packages/shared/src/update.ts";
import { nightlyVersion } from "./nightly-version.ts";

const at = new Date("2026-12-15T04:05:00+01:00");

test("a nightly comes before the release being prepared", () => {
  const version = nightlyVersion(["0.4.0"], ["v1.3.0"], at);
  expect(version).toBe("0.4.0-nightly.202612150305");
  expect(isNewer("0.4.0", version)).toBe(true);
});

test("once that release is tagged, nightlies lead to the next minor", () => {
  const version = nightlyVersion(["0.4.0", "0.3.0"], ["v0.4.0"], at);
  expect(version).toBe("0.5.0-nightly.202612150305");
  expect(isNewer(version, "0.4.0")).toBe(true);
});
