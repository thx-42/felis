// `[[...]]` links as the library reads them (D-118), for the server's index
// and the editor's rendering alike: one set of rules for code and targets.

const wikilinkPattern = /\[\[([^\]\n]+)\]\]/g;
const inlineCodePattern = /(`+)[\s\S]*?\1/g;
const fencePattern = /^\s{0,3}(`{3,}|~{3,})/;

type Fence = { marker: string; length: number };

function fenceAt(line: string): Fence | null {
  const match = fencePattern.exec(line);
  const marker = match?.[1];
  if (!marker) return null;
  return { marker: marker[0] ?? marker, length: marker.length };
}

function outsideInlineCode(
  line: string,
  transform: (text: string) => string,
): string {
  let output = "";
  let cursor = 0;
  for (const match of line.matchAll(inlineCodePattern)) {
    output += transform(line.slice(cursor, match.index));
    output += match[0];
    cursor = match.index + match[0].length;
  }
  return output + transform(line.slice(cursor));
}

/**
 * Replaces every `[[...]]` outside code fences and inline code by what
 * `replace` returns for its inside.
 */
export function replaceWikilinks(
  markdown: string,
  replace: (inner: string) => string,
): string {
  let fence: Fence | null = null;
  return markdown
    .split("\n")
    .map((line) => {
      const opened = fenceAt(line);
      if (fence) {
        if (
          opened &&
          opened.marker === fence.marker &&
          opened.length >= fence.length
        ) {
          fence = null;
        }
        return line;
      }
      if (opened) {
        fence = opened;
        return line;
      }
      return outsideInlineCode(line, (text) =>
        text.replace(wikilinkPattern, (_full, inner: string) => replace(inner)),
      );
    })
    .join("\n");
}

/** The note name of a link: alias and section removed, surrounding spaces trimmed. */
export function linkTarget(inner: string): string {
  const withoutAlias = inner.split("|")[0] ?? "";
  return (withoutAlias.split("#")[0] ?? "").trim();
}
