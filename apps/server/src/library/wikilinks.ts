import { linkTarget, replaceWikilinks } from "@felis/shared";

/** Applies `map` to the inside of every `[[...]]` outside code blocks and inline code. */
export function mapWikilinks(
  markdown: string,
  map: (inner: string) => string,
): string {
  return replaceWikilinks(markdown, (inner) => `[[${map(inner)}]]`);
}

/** Targets of `[[...]]` links, in order, without duplicates. */
export function wikilinksOf(markdown: string): string[] {
  const targets = new Set<string>();
  mapWikilinks(markdown, (inner) => {
    const target = linkTarget(inner);
    if (target) targets.add(target);
    return inner;
  });
  return [...targets];
}

function shortestThenAlphabetical(paths: string[]): string {
  const sorted = [...paths].sort((left, right) => {
    if (left.length !== right.length) return left.length - right.length;
    return left < right ? -1 : left > right ? 1 : 0;
  });
  return sorted[0] ?? "";
}

/** Resolves a link the Obsidian way: exact path first, then file name. */
export function resolveLink(target: string, paths: string[]): string | null {
  const wanted = linkTarget(target).toLowerCase();
  if (!wanted) return null;
  const exact = paths.filter((path) => path.toLowerCase() === wanted);
  if (exact.length > 0) return shortestThenAlphabetical(exact);
  const name = wanted.split("/").at(-1) ?? wanted;
  const byName = paths.filter((path) => {
    return (path.split("/").at(-1) ?? "").toLowerCase() === name;
  });
  if (byName.length === 0) return null;
  return shortestThenAlphabetical(byName);
}
