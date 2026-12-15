import { linkTarget, type NoteLink, replaceWikilinks } from "@felis/shared";

/** Where a rendered library link points: an existing note, or a missing one. */
export type LibraryLink =
  | { kind: "note"; path: string }
  | { kind: "new"; target: string };

function aliasOf(inner: string): string {
  const separator = inner.indexOf("|");
  return separator === -1 ? "" : inner.slice(separator + 1).trim();
}

function escapeLabel(text: string): string {
  return text.replace(/[\\[\]]/g, (character) => `\\${character}`);
}

export function noteHref(path: string): string {
  return `#note:${encodeURIComponent(path)}`;
}

export function newHref(target: string): string {
  return `#new:${encodeURIComponent(target)}`;
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function parseLibraryHref(href: string): LibraryLink | null {
  if (href.startsWith("#note:")) {
    return { kind: "note", path: decode(href.slice("#note:".length)) };
  }
  if (href.startsWith("#new:")) {
    return { kind: "new", target: decode(href.slice("#new:".length)) };
  }
  return null;
}

/**
 * Turns `[[Target|alias]]` into a Markdown link. Resolved targets go to the
 * note; missing ones carry the target so the interface can offer to create it.
 */
export function linkWikilinks(
  body: string,
  links: readonly NoteLink[],
): string {
  const resolved = new Map(
    links.map((link) => [link.target.toLowerCase(), link.path] as const),
  );
  return replaceWikilinks(body, (inner) => {
    const target = linkTarget(inner);
    if (target === "") return `[[${inner}]]`;
    const alias = aliasOf(inner) || target;
    const path = resolved.get(target.toLowerCase()) ?? null;
    const href = path === null ? newHref(target) : noteHref(path);
    return `[${escapeLabel(alias)}](${href})`;
  });
}
