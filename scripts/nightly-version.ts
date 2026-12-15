// Number builds within the release being prepared (D-251).
// Usage: node scripts/nightly-version.ts
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { isNewer } from "../packages/shared/src/update.ts";

export function nightlyVersion(
  prepared: readonly string[],
  tags: readonly string[],
): string {
  if (prepared.length === 0) {
    throw new Error(
      "No version is prepared in docs/nouveautes: add a <version>.json file before building a nightly.",
    );
  }
  const highest = prepared.reduce((best, version) =>
    isNewer(version, best) ? version : best,
  );
  const [major, minor] = highest.split(".").map(Number);
  const base = tags.includes(`v${highest}`)
    ? `${major}.${(minor ?? 0) + 1}.0`
    : highest;
  const prefix = `v${base}-nightly.`;
  const builds = tags.filter((tag) => tag.startsWith(prefix));
  // Older clients need one last large number to install the new comparator.
  const bridge = "0.4.0-nightly.999999999999";
  if (
    base === "0.4.0" &&
    builds.some((tag) => tag.length === prefix.length + 12) &&
    !builds.includes(`v${bridge}`)
  ) {
    return bridge;
  }
  const numbers = builds
    .map((tag) => tag.slice(prefix.length))
    .filter((suffix) => /^\d{1,11}$/.test(suffix))
    .map(Number);
  return `${base}-nightly.${Math.max(0, ...numbers) + 1}`;
}

if (import.meta.main) {
  const git = (...args: string[]): string =>
    execFileSync("git", args, { encoding: "utf8" }).trim();
  const prepared = readdirSync("docs/nouveautes")
    .filter((file) => file.endsWith(".json"))
    .map((file) => file.slice(0, -".json".length));
  const tags = git("tag", "--list", "v*").split("\n");
  process.stdout.write(`${nightlyVersion(prepared, tags)}\n`);
}
