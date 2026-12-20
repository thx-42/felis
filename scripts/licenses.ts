/**
 * Fails when a production dependency carries a license felis cannot ship
 * (AGENTS.md, rule 1). Exceptions are named one by one with their reason.
 */
import { execFileSync } from "node:child_process";
import { z } from "zod";

/** Permissive licenses, and weak copyleft limited to its own files (D-257). */
const allowed = new Set([
  "MIT",
  "MIT-0",
  "ISC",
  "0BSD",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "Apache-2.0",
  "BlueOak-1.0.0",
  "Unlicense",
  "CC0-1.0",
  "Python-2.0",
  "MPL-2.0",
  "OFL-1.1",
]);

/** Packages allowed whatever their license says, and why. */
const exceptions: Record<string, string> = {
  "@anthropic-ai/claude-agent-sdk": "LICENSE-EXCEPTION.md (AGPL section 7)",
  "@anthropic-ai/claude-agent-sdk-darwin-arm64":
    "LICENSE-EXCEPTION.md (AGPL section 7)",
  "@anthropic-ai/claude-agent-sdk-darwin-x64":
    "LICENSE-EXCEPTION.md (AGPL section 7)",
  "@anthropic-ai/claude-agent-sdk-linux-x64":
    "LICENSE-EXCEPTION.md (AGPL section 7)",
  "@anthropic-ai/claude-agent-sdk-linux-arm64":
    "LICENSE-EXCEPTION.md (AGPL section 7)",
  // Turndown's DOM: both licenses are permissive and both apply (D-275).
  "@mixmark-io/domino": "BSD-2-Clause AND MIT",
  // Photon's protobuf runtime: both licenses are permissive and both apply (D-286).
  "@bufbuild/protobuf": "Apache-2.0 AND BSD-3-Clause",
  // Mammoth's transitive dependencies: permissive licenses not in the allowlist.
  argparse: "PSF-2.0 (permissive; mammoth dependency)",
  duck: "BSD-2-Clause (metadata says BSD; mammoth dependency)",
  pako: "MIT AND Zlib (both permissive; mammoth dependency)",
};

const listing = z.record(
  z.string(),
  z.array(z.object({ name: z.string(), versions: z.array(z.string()) })),
);

/** True when one of an SPDX expression's choices is allowed ("A OR B"). */
export function licenseAllowed(expression: string): boolean {
  // Only simple alternatives are supported. Never flatten a conjunction.
  if (/\b(?:AND|WITH)\b/.test(expression)) return false;
  const choices = expression.replace(/[()]/g, "").split(/\s+OR\s+/);
  return choices.some((choice) => allowed.has(choice.trim()));
}

/** The packages whose license is neither allowed nor an exception. */
export function refused(byLicense: z.infer<typeof listing>): string[] {
  return Object.entries(byLicense).flatMap(([license, packages]) =>
    licenseAllowed(license)
      ? []
      : packages
          .filter((pkg) => !Object.hasOwn(exceptions, pkg.name))
          .map((pkg) => `${pkg.name}@${pkg.versions.join(",")}: ${license}`),
  );
}

if (import.meta.main) {
  const output = execFileSync(
    "pnpm",
    ["-r", "licenses", "list", "--prod", "--json"],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const bad = refused(listing.parse(JSON.parse(output)));
  if (bad.length > 0) {
    process.stderr.write(
      `Licenses felis cannot ship (see AGENTS.md, rule 1):\n${bad.join("\n")}\n`,
    );
    process.exit(1);
  }
}
