// The version of a build of dev (D-251): the one being prepared, then the date of
// its commit, so that each nightly is later than the one before and earlier than
// its release. The one being prepared is the highest docs/nouveautes file, or the
// next minor once that one is tagged.
// Usage: node scripts/nightly-version.ts
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { isNewer } from "../packages/shared/src/update.ts";

export function nightlyVersion(
  prepared: readonly string[],
  tags: readonly string[],
  builtAt: Date,
): string {
  const highest = prepared.reduce((best, version) =>
    isNewer(version, best) ? version : best,
  );
  const [major, minor] = highest.split(".").map(Number);
  const base = tags.includes(`v${highest}`)
    ? `${major}.${(minor ?? 0) + 1}.0`
    : highest;
  const stamp = builtAt.toISOString().replace(/\D/g, "").slice(0, 12);
  return `${base}-nightly.${stamp}`;
}

if (import.meta.main) {
  const git = (...args: string[]): string =>
    execFileSync("git", args, { encoding: "utf8" }).trim();
  const prepared = readdirSync("docs/nouveautes")
    .filter((file) => file.endsWith(".json"))
    .map((file) => file.slice(0, -".json".length));
  const builtAt = new Date(git("log", "-1", "--format=%cI"));
  const tags = git("tag", "--list", "v*").split("\n");
  process.stdout.write(`${nightlyVersion(prepared, tags, builtAt)}\n`);
}
