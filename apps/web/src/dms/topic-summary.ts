/** Use a sentence from the newest reply, keeping short corrections ahead of older results. */
export function topicSummary(reply: string, sentences: Intl.Segmenter) {
  const text = reply
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .trim();
  let first = "";
  for (const { segment } of sentences.segment(text)) {
    const line = segment.replace(/\s+/g, " ").trim();
    if (!first) first = line;
    if (line.length >= 24) return line;
  }
  return first;
}
