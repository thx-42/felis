function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

type Segment = { start: number; text: string; marked: boolean };

function segmentsOf(text: string, pattern: RegExp): Segment[] {
  const segments: Segment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      segments.push({
        start: cursor,
        text: text.slice(cursor, start),
        marked: false,
      });
    }
    segments.push({ start, text: match[0], marked: true });
    cursor = start + match[0].length;
  }
  if (cursor < text.length) {
    segments.push({
      start: cursor,
      text: text.slice(cursor),
      marked: false,
    });
  }
  return segments;
}

/** Marks every searched word in a text. */
export function Highlight({ text, query }: { text: string; query: string }) {
  const terms = query
    .trim()
    .split(/\s+/)
    .filter((term) => term !== "");
  if (terms.length === 0) return <>{text}</>;
  const alternatives = terms
    .map(escapeRegExp)
    .sort((left, right) => right.length - left.length);
  const pattern = new RegExp(alternatives.join("|"), "gi");
  return (
    <>
      {segmentsOf(text, pattern).map((segment) =>
        segment.marked ? (
          <mark
            key={segment.start}
            className="rounded-[3px] bg-warn/35 px-0.5 text-inherit"
          >
            {segment.text}
          </mark>
        ) : (
          segment.text
        ),
      )}
    </>
  );
}
