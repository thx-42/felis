import type { SpawnerLink } from "../computers/link.ts";

type Link = Pick<SpawnerLink, "request">;

const TIMEOUT_MS = 10_000;
const LIMIT = 8;

/** What is changed now, then what the last commits touched; only files that still exist. */
const script = `
{
  git status --porcelain | sed 's/^...//; s/.* -> //'
  git log -n 30 --name-only --format=
} 2>/dev/null | awk 'NF && !seen[$0]++' | while IFS= read -r file; do
  [ -f "$file" ] && printf '%s\\n' "$file"
done | head -${LIMIT}
true
`;

/** The files lately modified in the project, the freshest first. */
export async function recentFiles(
  link: Link,
  projectId: string,
): Promise<string[]> {
  const read = await link.request({
    type: "project.exec",
    projectId,
    command: script,
    timeoutMs: TIMEOUT_MS,
  });
  return read.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}
