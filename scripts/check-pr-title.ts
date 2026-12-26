// Validates a PR title against commitlint.config.js without installing npm
// dependencies, so the PR title workflow runs in a few seconds.
import config from "../commitlint.config.js";

const types = new Set<string>(config.rules["type-enum"][2]);
const scopes = new Set<string>(config.rules["scope-enum"][2]);
const headerPattern = /^([a-z]+)(?:\(([^)]+)\))?(!)?: (.+)$/;
const maxHeaderLength = 100;

/** Returns an error message when `title` violates the commit rules, or undefined. */
export function validatePrTitle(title: string): string | undefined {
  const trimmed = title.trim();
  if (trimmed === "" || trimmed.includes("\n")) {
    return "PR title must be a single non-empty line.";
  }
  if (trimmed.length > maxHeaderLength) {
    return `PR title must be at most ${maxHeaderLength} characters (got ${trimmed.length}).`;
  }
  const match = headerPattern.exec(trimmed);
  if (!match) {
    return "PR title must match 'type(scope): description' (or 'type: description').";
  }
  const [, type = "", rawScope, , subject = ""] = match;
  if (!types.has(type)) {
    return `Unknown type '${type}'. Expected one of: ${[...types].join(", ")}.`;
  }
  if (rawScope !== undefined) {
    const parts = rawScope.split(/[,/\\]/).map((part) => part.trim());
    const invalid = parts.find((part) => !scopes.has(part));
    if (invalid !== undefined) {
      return `Unknown scope '${invalid}'. Expected one of: ${[...scopes].join(", ")}.`;
    }
  }
  if (subject.trim() === "") {
    return "PR title description must not be empty.";
  }
  if (subject.endsWith(".")) {
    return "PR title must not end with a period.";
  }
  return undefined;
}

if (import.meta.main) {
  const title = process.env.TITLE ?? process.argv[2] ?? "";
  const error = validatePrTitle(title);
  if (error !== undefined) {
    process.stderr.write(`${error}\nGot: ${title}\n`);
    process.exit(1);
  }
}
