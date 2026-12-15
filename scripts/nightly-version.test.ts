import { expect, test } from "vitest";
import { isNewer, newestRelease } from "../packages/shared/src/update.ts";
import { nightlyVersion } from "./nightly-version.ts";

test("refuses an empty docs/nouveautes with a clear message", () => {
  expect(() => nightlyVersion([], [])).toThrow(/docs\/nouveautes/);
});

test("build numbers survive pruning and restart for each release", () => {
  const tags = ["v0.4.0", "v0.4.0-nightly.42"];
  expect(nightlyVersion(["0.4.0", "0.3.0"], tags)).toBe("0.5.0-nightly.1");
  tags.push("v0.5.0-nightly.10", "v0.5.0-nightly.9");
  const next = nightlyVersion(["0.4.0"], tags);
  expect(next).toBe("0.5.0-nightly.11");
  expect(isNewer(next, "0.4.0")).toBe(true);
  expect(isNewer("0.5.0", next)).toBe(true);
});

test("date-based clients can install the transition build then the first short build", () => {
  const old = "v0.4.0-nightly.202612151303";
  const bridge = nightlyVersion(["0.4.0"], [old]);
  expect(bridge).toBe("0.4.0-nightly.999999999999");
  expect(isNewer(bridge, old)).toBe(true);
  const tags = [old, `v${bridge}`];
  const next = nightlyVersion(["0.4.0"], tags);
  expect(next).toBe("0.4.0-nightly.1");
  tags.push(`v${next}`);
  expect(newestRelease(tags.map((tag_name) => ({ tag_name })))?.tag_name).toBe(
    `v${next}`,
  );
  expect(nightlyVersion(["0.4.0"], tags)).toBe("0.4.0-nightly.2");
});
