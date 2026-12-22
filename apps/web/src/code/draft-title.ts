/** A title from what is asked, until the first answer gives a better one. */
export function draftTitle(message: string): string {
  const line = message.trim().split("\n")[0] ?? "";
  return line.length > 60 ? `${line.slice(0, 59).trimEnd()}…` : line;
}
